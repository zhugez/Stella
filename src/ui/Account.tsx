import { Check, ChevronDown, Link2, LogOut, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { api, disown, foreign, sendPoints, sync, useSyncStatus, vacate } from "../account/client";
import { animalsOf, DAY_MAX, daysLeft, GOAL_EACH, NICK_MAX, standing, TEAM_NAME_MAX, type AccountState, type Member, type Team } from "../account/team";
import { GOOGLE_CLIENT_ID } from "../config";
import { LOCALE, tr, useLang, useT, type TranslationKey } from "../i18n";
import { store } from "../store/store";
import { Animal, AnimalPicker, Race } from "./Race";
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

const WHY: Record<string, TranslationKey> = { full: "team_full", no_team: "team_gone", in_team: "team_already", name: "team_bad_name", animal_taken: "team_animal_taken" };
const explain = (e: Error) => toast(tr(WHY[e.message] ?? "account_failed"), "warn");

/** Signs in. Progress made here with another account is never mixed into this one. */
async function enter(credential: string): Promise<AccountState> {
  const s = await api("POST", "session", { credential });
  if (s.signedIn && foreign(s.id)) {
    if (!confirm(tr("sync_other"))) return api("DELETE", "session");
    await vacate();
  }
  return catchUp(s);
}
/** Brings progress in step, then the points; neither stops the page from showing the account. */
async function catchUp(s: AccountState): Promise<AccountState> {
  if (!s.signedIn) return s;
  await sync().catch(() => null);
  return s.team ? sendPoints().catch(() => s) : s;
}

/** The account, kept up to date; the setter takes the answer to a change. */
function useAccountState() {
  const [state, setState] = useState<AccountState | "loading" | "offline">("loading");
  useEffect(() => {
    let live = true;
    // Again whenever the page comes back into view: someone may have been let in, or be waiting to be.
    const load = () => {
      if (document.hidden) return;
      api("GET", "session")
        .then((s) => {
          if (live) setState(s);
          // Unless the account was changed meanwhile: that answer is newer.
          return catchUp(s).then((next) => live && setState((old) => (old === s ? next : old)));
        })
        .catch(() => live && setState((old) => (old === "loading" ? "offline" : old)));
    };
    load();
    document.addEventListener("visibilitychange", load);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  return [state, setState] as const;
}

/** The name of the team someone was invited to by link. */
function useInvite(code: string | null, panel: RefObject<HTMLElement | null>, onGone: () => void) {
  const [invite, setInvite] = useState<string | null>(null);
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => {
    if (!code) return;
    let live = true;
    panel.current?.scrollIntoView({ block: "center" });
    api<{ name: string }>("GET", `team?code=${encodeURIComponent(code)}`).then((x) => live && setInvite(x.name), (e: Error) => {
      if (!live) return;
      gone.current();
      explain(e);
    });
    return () => {
      live = false;
    };
  }, [code, panel]);
  return invite;
}

type Run = (change: Promise<AccountState>) => Promise<void>;

/** The account, which carries progress from device to device, and the team. */
export function Account() {
  const t = useT();
  const panel = useRef<HTMLElement>(null);
  const [state, setState] = useAccountState();
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get("join"));
  const invite = useInvite(code, panel, () => setCode(null));
  /** The animal chosen before there is a team. */
  const [animal, setAnimal] = useState(-1);
  /** Runs a change; the answer is the new state. */
  const run = useCallback((change: Promise<AccountState>) => change.then(setState, explain), [setState]);


  const left = daysLeft(Date.now());
  const known = typeof state === "object" ? state : null;
  const team = known?.signedIn ? known.team : null;
  // Before there is a team, your own animal waits at the foot of the mountain.
  const crew: Member[] = team?.members ?? [{ id: known?.signedIn ? known.id : "me", nick: "", me: true, points: 0, last: 0, animal }];
  // An invitation has done its work once its team is this one. Someone still waiting is not told the code.
  const arrived = !!team && (team.admitted ? team.code === code : team.name === invite);
  const pending = arrived ? null : invite;
  useEffect(() => {
    if (code && arrived) history.replaceState(null, "", location.pathname);
  }, [code, arrived]);

  return (
    <section className="panel team" ref={panel} aria-busy={state === "loading"}>
      <Race members={crew} {...(team?.admitted ? { title: team.name, lead: standingText(team.members), note: t(left === 1 ? "team_last_day" : "team_days_left").replace("{n}", String(left)) } : { title: t("team_title") })} />
      {state === "offline" && <p className="muted">{t("account_offline")}</p>}
      {pending && <p className="team-invite">{t(team ? "team_invite_leave" : "team_invite").replace("{team}", pending)}</p>}
      {known && !known.signedIn && (
        <>
          <p className="muted">{t("team_note")}</p>
          <SignIn onCredential={(credential) => run(enter(credential))} />
        </>
      )}
      {known?.signedIn && !team && <Enter key={pending ?? ""} code={pending && code} animal={animal} shown={animalsOf(crew).get(crew[0].id)!} onAnimal={setAnimal} run={run} />}
      {team && (team.admitted ? <Board team={team} run={run} /> : <Waiting team={team} run={run} />)}
      {known?.signedIn && <AccountLinks run={run} />}
    </section>
  );
}

function Waiting({ team, run }: { team: Team; run: Run }) {
  const t = useT();
  return (
    <>
    <p>{t("team_waiting").replace("{team}", team.name)}</p>
    <div className="data-actions">
      <button className="btn btn-ghost" onClick={() => run(api("DELETE", "member"))}>
        <X size={18} /> {t("team_withdraw")}
      </button>
    </div>
    </>
  );
}

function AccountLinks({ run }: { run: Run }) {
  const t = useT();
  return (
    <p className="muted team-account">
      <SyncLine />{" "}
      <button className="link" onClick={() => run(sync().catch(() => null).then(() => api("DELETE", "session")))}>
        {t("account_sign_out")}
      </button>{" "}
      <button className="link" onClick={() => confirm(t("account_delete_confirm")) && run(api("DELETE", "account").then((s) => (disown(), s)))}>
        {t("account_delete")}
      </button>
    </p>
  );
}

function SyncLine() {
  const t = useT();
  const lang = useLang();
  const status = useSyncStatus();
  if (status === "never") return <>{t("sync_busy")}</>;
  if (status === "failed") return <>{t("sync_failed")}</>;
  return <>{t("sync_done").replace("{time}", new Date(status).toLocaleTimeString(LOCALE[lang], { hour: "2-digit", minute: "2-digit" }))}</>;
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
        id.renderButton(box.current, { theme: "outline", size: "large", shape: "pill", text: "continue_with", locale: lang });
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
          <Link2 size={18} /> {t("account_sign_in")}
        </button>
      )}
    </div>
  );
}

/** Join the team of an invitation, or make one. `shown` is the animal on the mountain, also while none is chosen. */
function Enter({ code, animal, shown, onAnimal, run }: { code: string | null; animal: number; shown: number; onAnimal: (n: number) => void; run: Run }) {
  const t = useT();
  const [name, setName] = useState("");
  const [nick, setNick] = useState(() => [...store.get().settings.name].slice(0, NICK_MAX).join(""));
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await run((code ? api("POST", "member", { code, nick, animal }) : api("POST", "team", { name, nick, animal })).then((s) => sendPoints().catch(() => s)));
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
      <div className="team-animal">
        <span>{t("team_animal")}</span>
        <AnimalPicker mine={shown} onPick={onAnimal} />
        {code && <p className="muted">{t("team_animal_note")}</p>}
      </div>
      <p className="muted">{t("team_consent")}</p>
      <button className="btn btn-primary" disabled={busy}>
        {t(code ? "team_join" : "team_make")}
      </button>
    </form>
  );
}

/** Whom to catch up with, in a sentence. */
function standingText(members: Member[]) {
  const s = standing(members);
  return tr(`team_${s.at}`).replace("{name}", "nick" in s ? s.nick : "").replace("{n}", "n" in s ? s.n.toLocaleString() : "");
}

function Board({ team, run }: { team: Team; run: Run }) {
  const t = useT();
  const { members } = team;
  const goal = members.length * GOAL_EACH;
  const total = members.reduce((n, m) => n + m.points, 0);
  const best = Math.max(...members.map((m) => m.last));
  const animals = animalsOf(members);
  const mine = animals.get(members.find((m) => m.me)!.id)!;
  const remove = (id: string) => run(api("DELETE", `member?id=${id}`));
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
    <div className="team-body">
      {team.waiting.length > 0 && (
        <ul className="team-board team-waiting" aria-label={t("team_requests")}>
          {team.waiting.map(({ id, nick }) => (
            <li key={id}>
              <span>{t("team_request").replace("{name}", nick)}</span>
              <button className="btn btn-ghost" onClick={() => run(api("PATCH", `member?id=${id}`))}>
                <Check size={18} /> {t("team_admit")}
              </button>
              <button className="icon-btn" onClick={() => remove(id)} aria-label={`${t("team_refuse")}: ${nick}`} title={t("team_refuse")}>
                <X size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="team-goal">
        <p>{t(total >= goal ? "team_goal_met" : "team_goal").replace("{n}", total.toLocaleString()).replaceAll("{goal}", goal.toLocaleString())}</p>
        <button className="btn btn-primary" onClick={share}>
          <Link2 size={18} /> {t("team_share")}
        </button>
      </div>
      <details className="team-all">
        <summary>
          <Animal n={mine} /> {t("team_animal_change")} <ChevronDown size={18} aria-hidden="true" />
        </summary>
        <AnimalPicker mine={mine} taken={new Map(members.filter((m) => !m.me && m.animal >= 0).map((m) => [m.animal, m.nick]))} onPick={(animal) => run(api("POST", "animal", { animal }))} />
      </details>
      <details className="team-all">
        <summary>
          {t("team_all").replace("{n}", String(members.length))} <ChevronDown size={18} aria-hidden="true" />
        </summary>
        <ol className={`team-board ${team.leader ? "is-led" : ""}`}>
          {members.map((m) => (
            <li key={m.id} className={m.me ? "is-me" : ""}>
              <b>{1 + members.filter((x) => x.points > m.points).length}</b>
              <Animal n={animals.get(m.id)!} />
              <span>
                {m.nick}
                {m.me && <small> · {t("team_you")}</small>}
              </span>
              <em>{t("team_points").replace("{n}", m.points.toLocaleString())}</em>
              {team.leader && !m.me && (
                <button
                  className="icon-btn"
                  onClick={() => confirm(t("team_remove_confirm").replace("{name}", m.nick)) && remove(m.id)}
                  aria-label={`${t("team_remove")}: ${m.nick}`}
                  title={t("team_remove")}
                >
                  <X size={18} />
                </button>
              )}
            </li>
          ))}
        </ol>
        <p className="muted">
          {best > 0 && <>{t("team_last").replace("{names}", members.filter((m) => m.last === best).map((m) => m.nick).join(", ")).replace("{n}", String(best))} </>}
          {t("team_rule").replace("{max}", String(DAY_MAX))}
        </p>
        <div className="data-actions">
          {team.leader && (
            <button className="btn btn-ghost" onClick={() => confirm(t("team_new_link_confirm")) && run(api("POST", "code").then((s) => (toast(t("team_new_link_done"), "ok"), s)))}>
              <RefreshCw size={18} /> {t("team_new_link")}
            </button>
          )}
          <button className="btn btn-ghost btn-danger" onClick={() => confirm(t("team_leave_confirm")) && run(api("DELETE", "member"))}>
            <LogOut size={18} /> {t("team_leave")}
          </button>
        </div>
      </details>
    </div>
  );
}
