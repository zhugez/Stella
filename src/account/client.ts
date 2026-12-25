import { useEffect } from "react";
import { store, useStore } from "../store/store";
import { recent, type AccountState } from "./team";

/** Set while this browser is signed in and in a team; without it nothing is ever sent. */
const IN_TEAM = "stella:team";

/** Calls the Worker; a refusal is thrown as an Error with the Worker's word for it. */
export async function api<T = AccountState>(method: string, path: string, body?: object): Promise<T> {
  const res = await fetch(`/api/${path}`, { method, body: body && JSON.stringify(body) });
  const data = (await res.json()) as T & { error?: string; signedIn?: boolean; team?: unknown };
  if (!res.ok) {
    if (data.error === "signed_out") localStorage.removeItem(IN_TEAM);
    throw new Error(data.error);
  }
  if ("signedIn" in data) {
    if (data.team) localStorage.setItem(IN_TEAM, "1");
    else localStorage.removeItem(IN_TEAM);
  }
  return data;
}

/** Sends the recent answers for the Worker to count. The private word list is not part of the game. */
export function sendPoints() {
  const { progress, settings } = store.get();
  return api("POST", "points", { now: Date.now(), answers: settings.dataset === "open" ? recent(progress.log) : [] });
}

/** Keeps the team's board up to date: half a minute after the app opens, and after the last answer. */
export function useTeamSync() {
  const log = useStore((s) => s.progress.log);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (localStorage.getItem(IN_TEAM)) void sendPoints().catch(() => null); // Sent again next time.
    }, 30_000);
    return () => window.clearTimeout(timer);
  }, [log]);
}
