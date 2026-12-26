import { useEffect, useSyncExternalStore } from "react";
import { currentLocation } from "../lib/router";
import { readingStore, sanitizeReading } from "../store/reading";
import { emptyProgress, flush, sanitizeProgress, sanitizeSettings, store } from "../store/store";
import { shared, syncOnce, type Local, type Meta, type Save, type Server } from "./merge";
import { recent, type AccountState } from "./team";

/** The account this browser is signed in to, and whether it is in a team; without them nothing is ever sent. */
const ACCOUNT = "stella:account";
const IN_TEAM = "stella:team";
/** What this device last agreed on with the server. */
const META = "stella:sync";
const DATASET = "word-atlas-open";

/** Calls the Worker; a refusal is thrown as an Error with the Worker's word for it. */
export async function api<T = AccountState>(method: string, path: string, body?: object | string): Promise<T> {
  const res = await fetch(`/api/${path}`, { method, body: typeof body === "object" ? JSON.stringify(body) : body });
  const data = (await res.json()) as T & { error?: string; signedIn?: boolean; id?: string; team?: unknown };
  if (data.signedIn === false || data.error === "signed_out") {
    localStorage.removeItem(ACCOUNT);
    localStorage.removeItem(IN_TEAM);
  }
  if (!res.ok) throw new Error(data.error);
  if (data.signedIn) {
    localStorage.setItem(ACCOUNT, data.id!);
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

/* ---------- the same progress on every device ---------- */

export async function pack(value: unknown): Promise<string> {
  const zipped = new Response(new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream("gzip")));
  const bytes = new Uint8Array(await zipped.arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
export async function unpack(data: string): Promise<unknown> {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
}

const serverFor = (user: string): Server => ({
  async get(rev) {
    const got = await api<{ rev: number; data: string | null }>("GET", `progress?user=${user}&rev=${rev}`);
    if (!got.data) return { rev: got.rev, save: null };
    const save = (await unpack(got.data)) as Save;
    // Written by a newer version of the app: leave it alone until this one is updated.
    if (save.v !== 1) throw new Error("newer");
    return { rev: got.rev, save: { ...save, progress: sanitizeProgress(save.progress, DATASET), settings: shared(sanitizeSettings(save.settings)), reading: sanitizeReading(save.reading) } };
  },
  async put(rev, save) {
    const data = await pack(save);
    return api<{ rev: number }>("PUT", `progress?user=${user}&rev=${rev}`, data).then((x) => x.rev, (e: Error) => {
      if (e.message === "stale") return null;
      throw e;
    });
  },
});

const meta = (): Meta | null => JSON.parse(localStorage.getItem(META) ?? "null");
/** Refuses while readings cannot be read or kept: what is here would replace the account's copy. */
function read(): Local {
  const { progress: reading, error } = readingStore.status();
  if (error) throw new Error("storage");
  return { progress: store.get().progress, settings: shared(store.get().settings), reading };
}
/** While a merge is written, so that it does not count as something new to send. */
let applying = false;
function apply(next: Local) {
  const { progress } = store.get();
  applying = true;
  try {
    store.progress(() => next.progress);
    store.settings(next.settings);
    flush();
    // Not on disk: take it back, or the next try counts the same days twice.
    if (store.get().saveError) store.progress(() => progress);
  } finally {
    applying = false;
  }
  // The merge has to be on disk before the note that it was made.
  if (store.get().saveError) throw new Error("storage");
}
function adopt(reading: Local["reading"]) {
  applying = true;
  try {
    readingStore.adopt(reading);
  } finally {
    applying = false;
  }
}
const device = {
  read,
  apply(next: Local) {
    // Readings first: were they to fail after the rest, the next merge would count the same days twice.
    adopt(next.reading);
    read();
    apply(next);
  },
  meta,
  // A reset may have come in while a request was under way.
  keep: (m: Meta) => localStorage.setItem(META, JSON.stringify({ ...m, reset: Math.max(m.reset, meta()?.reset ?? 0) })),
  studying: () => currentLocation().route.page === "learn",
};

export type SyncStatus = "never" | "failed" | number;
let status: SyncStatus = "never";
const watchers = new Set<() => void>();
const report = (next: SyncStatus) => {
  status = next;
  watchers.forEach((f) => f());
};
const watch = (f: () => void) => {
  watchers.add(f);
  return () => void watchers.delete(f);
};
/** When progress was last in step with the account, on this visit. */
export const useSyncStatus = () => useSyncExternalStore(watch, () => status, (): SyncStatus => "never");

/** One tab at a time. */
async function alone(run: () => Promise<void>) {
  await (navigator.locks ? navigator.locks.request("stella:sync", run) : run());
}

/** Brings this device and the account in step. */
export async function sync(): Promise<void> {
  const user = localStorage.getItem(ACCOUNT);
  const { progress, settings } = store.get();
  if (!user || settings.dataset !== "open" || progress.datasetId !== DATASET) return;
  try {
    await alone(() => syncOnce(device, serverFor(user), user));
    report(Date.now());
  } catch (e) {
    report("failed");
    throw e;
  }
}

/** Whether progress on this device was made with another account than the one now signed in. */
export const foreign = (id: string) => (meta()?.user ?? id) !== id;
/** Empties this device, for someone else to take over. Until that has worked it stays with its old account, which refuses to sync with the new one. */
export const vacate = () =>
  alone(async () => {
    const reading: Local["reading"] = { version: 1, attempts: {} };
    apply({ progress: emptyProgress(DATASET), settings: shared(store.get().settings), reading });
    adopt(reading);
    if (Object.keys(readingStore.status().progress.attempts).length) throw new Error("storage");
    localStorage.removeItem(META);
  });
/** Lets go of the account; progress stays, and belongs to no account any more. */
export const disown = () => localStorage.removeItem(META);

/** Tell the account that progress was replaced as a whole. Signed out, this device simply starts over on its own. */
export function replaced() {
  const m = meta();
  if (!m) return;
  if (!localStorage.getItem(ACCOUNT)) return disown();
  localStorage.setItem(META, JSON.stringify({ ...m, reset: Math.max(Date.now(), m.reset + 1) }));
  void syncAll().catch(() => null);
}
export const signedIn = () => !!localStorage.getItem(ACCOUNT);

/** Progress first, then the points it earned. */
async function syncAll() {
  await sync();
  if (localStorage.getItem(IN_TEAM)) await sendPoints();
}

/** Keeps the account up to date: when the app opens or comes back into view, half a minute after the last change, and when it is left. */
export function useAccountSync() {
  useEffect(() => {
    let timer: number | undefined;
    let waiting = false;
    const go = () => {
      window.clearTimeout(timer);
      waiting = false;
      if (signedIn()) void syncAll().catch(() => null); // Tried again at the next chance.
    };
    const later = () => {
      if (applying) return;
      waiting = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(go, 30_000);
    };
    const seen = () => {
      if (!document.hidden || waiting) go();
    };
    timer = window.setTimeout(go, 1500);
    const stop = [store.subscribe(later), readingStore.subscribe(later)];
    document.addEventListener("visibilitychange", seen);
    return () => {
      window.clearTimeout(timer);
      stop.forEach((f) => f());
      document.removeEventListener("visibilitychange", seen);
    };
  }, []);
}
