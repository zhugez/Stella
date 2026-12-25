import { LogIn, LogOut, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GOOGLE_CLIENT_ID } from "../config";
import { tr, useLang, useT } from "../i18n";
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

async function call(method: string, path: string, body?: object): Promise<boolean> {
  const res = await fetch(`/api/${path}`, { method, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(String(res.status));
  return ((await res.json()) as { signedIn: boolean }).signedIn;
}

export function Account() {
  const t = useT();
  const lang = useLang();
  const [state, setState] = useState<"loading" | "out" | "asking" | "in" | "offline">("loading");
  const box = useRef<HTMLDivElement>(null);
  const show = (signedIn: boolean) => setState(signedIn ? "in" : "out");

  useEffect(() => {
    let live = true;
    call("GET", "session").then((on) => live && show(on), () => live && setState("offline"));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (state !== "asking") return;
    let live = true;
    const fail = () => {
      if (!live) return;
      toast(tr("account_failed"), "warn");
      setState("out");
    };
    loadGoogle().then(() => {
      if (!live || !box.current || !window.google) return;
      const { id } = window.google.accounts;
      id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: ({ credential }) => void call("POST", "session", { credential }).then((on) => live && show(on), fail) });
      id.renderButton(box.current, { theme: "outline", size: "large", shape: "pill", text: "signin_with", locale: lang });
    }, fail);
    return () => {
      live = false;
    };
  }, [state, lang]);

  const leave = (path: "session" | "account") => void call("DELETE", path).then(show, () => toast(t("account_failed"), "warn"));

  return (
    <section className="panel" aria-busy={state === "loading"}>
      <h3 className="eyebrow">{t("account_title")}</h3>
      <p className="muted">{t(state === "in" ? "account_on" : state === "offline" ? "account_offline" : "account_note")}</p>
      <div className="data-actions">
        {state === "out" && (
          <button className="btn btn-ghost" onClick={() => setState("asking")}>
            <LogIn size={18} /> {t("account_sign_in")}
          </button>
        )}
        {/* Google's frame is light; in a dark page it would get a white box behind it. */}
        {state === "asking" && <div ref={box} style={{ colorScheme: "light" }} />}
        {state === "in" && (
          <>
            <button className="btn btn-ghost" onClick={() => leave("session")}>
              <LogOut size={18} /> {t("account_sign_out")}
            </button>
            <button className="btn btn-ghost btn-danger" onClick={() => confirm(t("account_delete_confirm")) && leave("account")}>
              <Trash2 size={18} /> {t("account_delete")}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
