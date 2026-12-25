import { Link2, LogIn, LogOut } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, sendPoints } from "../account/client";
import { GOAL_EACH, NICK_MAX, TEAM_NAME_MAX, type AccountState, type Member } from "../account/team";
import { GOOGLE_CLIENT_ID } from "../config";
import { tr, useLang, useT, type TranslationKey } from "../i18n";
import { store } from "../store/store";
import { toast } from "./Toast";

interface GoogleId {
  initialize(options: { client_id: string; callback: (r: { credential: string }) => void }): void;
  renderButton(box: HTMLElement, options: { theme: string; size: string; shape: string; text: string; locale: string }): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let script: Promise<void> | undefined;
/** Google's button. It is fetched only for someone who wants to sign in: until then Google learns nothing about a visit. */
const loadGoogle = () =>
  (script ??= new Promise<void>((ok, no) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.onload = () => ok();
    s.onerror = () => {
      script = undefined;
      s.remove();
      no(new Error("Google"));
    };
    document.head.appendChild(s);
  }));

const WHY: Record<string, TranslationKey> = { full: "team_full", no_team: "team_gone", in_team: "team_already", name: "team_bad_name" };
const explain = (e: Error) => toast(tr(WHY[e.message] ?? "account_failed"), "warn");

/** Signing in, and the team it is for. */
export function Account() {
  const t = useT();
  const panel = useRef<HTMLElement>(null);
  const [state, setState] = useState<AccountState | "loading" | "offline">("loading");
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get("join"));
  const [invite, setInvite] = useState<string | null>(null);
  /** Runs a change; the answer is the new state. */
  const run = useCallback((change: Promise<AccountState>) => change.then(setState, explain), []);

  useEffect(() => {
    let live = true;
    api("GET", "session")
      .then((s) => (s.signedIn && s.team ? sendPoints().catch(() => s) : s))
      .then((s) => live && setState(s), () => live && setState("offline"));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!code) return;
    let live = true;
    panel.current?.scrollIntoView({ block: "center" });
    api<{ name: string }>("GET", `team?code=${encodeURIComponent(code)}`).then((x) => live && setInvite(x.name), (e: Error) => {
      if (!live) return;
      setCode(null);
      explain(e);
    });
    return () => {
      live = false;
    };
  }, [code]);

  const known = typeof state === "object" ? state : null;
  const team = known?.signedIn ? known.team : null;
  // An invitation has done its work once its team is this one.
  const pending = invite && team?.code !== code ? invite : null;
  useEffect(() => {
    if (code && team?.code === code) history.replaceState(null, "", location.pathname);
  }, [code, team]);

  return (
    <section className="panel team" ref={panel} aria-busy={state === "loading"}>
      <h3 className="eyebrow">{t("team_title")}</h3>
      {state === "offline" && <p className="muted">{t("account_offline")}</p>}
      {pending && <p className="team-invite">{t(team ? "team_invite_leave" : "team_invite").replace("{team}", pending)}</p>}
      {known && !known.signedIn && (
        <>
          <p className="muted">{t("team_note")}</p>
          <SignIn onCredential={(credential) => run(api("POST", "session", { credential }))} />
        </>
      )}
      {known?.signedIn && !team && <Enter key={pending ?? ""} code={pending && code} run={run} />}
      {team && <Board team={team} run={run} />}
      {known?.signedIn && (
        <p className="muted team-account">
          {t("account_on")}{" "}
          <button className="link" onClick={() => run(api("DELETE", "session"))}>
            {t("account_sign_out")}
          </button>{" "}
          <button className="link" onClick={() => confirm(t("account_delete_confirm")) && run(api("DELETE", "account"))}>
            {t("account_delete")}
          </button>
        </p>
      )}
    </section>
  );
}

function SignIn({ onCredential }: { onCredential: (credential: string) => void }) {
  const t = useT();
  const lang = useLang();
  const [asking, setAsking] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const done = useRef(onCredential);
  done.current = onCredential;
  useEffect(() => {
    if (!asking) return;
    let live = true;
    loadGoogle().then(
      () => {
        if (!live || !box.current || !window.google) return;
        const { id } = window.google.accounts;
        id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: ({ credential }) => done.current(credential) });
        id.renderButton(box.current, { theme: "outline", size: "large", shape: "pill", text: "signin_with", locale: lang });
      },
      (e: Error) => {
        if (!live) return;
        explain(e);
        setAsking(false);
      },
    );
    return () => {
      live = false;
    };
  }, [asking, lang]);
  return (
    <div className="data-actions">
      {asking ? (
        // Google's frame is light; in a dark page it would get a white box behind it.
        <div ref={box} style={{ colorScheme: "light" }} />
      ) : (
        <button className="btn btn-ghost" onClick={() => setAsking(true)}>
          <LogIn size={18} /> {t("account_sign_in")}
        </button>
      )}
    </div>
  );
}

/** Join the team of an invitation, or make one. */
function Enter({ code, run }: { code: string | null; run: (change: Promise<AccountState>) => Promise<void> }) {
  const t = useT();
  const [name, setName] = useState("");
  const [nick, setNick] = useState(() => [...store.get().settings.name].slice(0, NICK_MAX).join(""));
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await run((code ? api("POST", "member", { code, nick }) : api("POST", "team", { name, nick })).then((s) => sendPoints().catch(() => s)));
    setBusy(false);
  };
  return (
    <form className="team-form" onSubmit={submit}>
      {!code && (
        <>
          <p className="muted">{t("team_make_note")}</p>
          <label>
            {t("team_name")}
            <input className="onboard-name" value={name} maxLength={TEAM_NAME_MAX} required onChange={(e) => setName(e.target.value)} />
          </label>
        </>
      )}
      <label>
        {t("team_nick")}
        <input className="onboard-name" value={nick} maxLength={NICK_MAX} required onChange={(e) => setNick(e.target.value)} />
      </label>
      <p className="muted">{t("team_consent")}</p>
      <button className="btn btn-primary" disabled={busy}>
        {t(code ? "team_join" : "team_make")}
      </button>
    </form>
  );
}

function Board({ team, run }: { team: { code: string; name: string; members: Member[] }; run: (change: Promise<AccountState>) => Promise<void> }) {
  const t = useT();
  const { members } = team;
  const goal = members.length * GOAL_EACH;
  const total = members.reduce((n, m) => n + m.points, 0);
  const best = Math.max(...members.map((m) => m.last));
  const share = async () => {
    const link = `${location.origin}/me?join=${team.code}`;
    try {
      await navigator.clipboard.writeText(link);
      toast(t("team_link_copied"), "ok");
    } catch {
      prompt(t("team_link"), link);
    }
  };
  return (
    <>
      <h4>{team.name}</h4>
      <label className="team-goal">
        <span>{t(total >= goal ? "team_goal_met" : "team_goal").replace("{n}", total.toLocaleString()).replace("{goal}", goal.toLocaleString())}</span>
        <progress value={Math.min(total, goal)} max={goal} />
      </label>
      <ol className="team-board">
        {members.map((m, i) => (
          <li key={i} className={m.me ? "is-me" : ""}>
            <b>{1 + members.filter((x) => x.points > m.points).length}</b>
            <span>
              {m.nick}
              {m.me && <small> · {t("team_you")}</small>}
            </span>
            <em>{t("team_points").replace("{n}", m.points.toLocaleString())}</em>
          </li>
        ))}
      </ol>
      <p className="muted">
        {best > 0 && <>{t("team_last").replace("{names}", members.filter((m) => m.last === best).map((m) => m.nick).join(", ")).replace("{n}", String(best))} </>}
        {t("team_rule")}
      </p>
      <div className="data-actions">
        <button className="btn btn-ghost" onClick={share}>
          <Link2 size={18} /> {t("team_share")}
        </button>
        <button className="btn btn-ghost btn-danger" onClick={() => confirm(t("team_leave_confirm")) && run(api("DELETE", "member"))}>
          <LogOut size={18} /> {t("team_leave")}
        </button>
      </div>
    </>
  );
}
