import { isNoteId } from "../lib/notes";
import { hashSeed } from "../lib/text";
import type { ReadingProgress } from "../store/reading";
import type { ActiveSession, DayStat, Note, Progress, Settings } from "../store/store";

/** The settings that belong to the learner and not to the device. */
const SHARED = ["name", "langPair", "accent", "autoplay", "dailyNew", "retention", "spell", "startLevel"] as const;
export type Shared = Pick<Settings, (typeof SHARED)[number]>;
export const shared = (s: Settings) => Object.fromEntries(SHARED.map((k) => [k, s[k]])) as unknown as Shared;

/** Everything about a learner that follows them. */
export interface Local {
  progress: Progress;
  settings: Shared;
  reading: ReadingProgress;
}
/** What the server keeps. */
export interface Save extends Local {
  v: 1;
  /** The latest writes in it, so a device whose answer got lost can tell that its write arrived. */
  ids: string[];
  /** When progress was last replaced as a whole, by a reset or a backup. Progress from before that is dropped. */
  reset: number;
}
/** What a device and the server last agreed on. It tells "added here" from "removed there", and what each side counted since. */
export interface Base {
  bookmarks: string[];
  notes: Record<string, number>;
  days: Progress["days"];
  session: string | null;
  settings: Shared;
  /** Missing in what was agreed on before single answers were compared. */
  reading?: ReadingProgress["attempts"];
}
export interface Meta {
  user: string;
  rev: number;
  base: Base | null;
  reset: number;
  ids: string[];
  /** Of what was last in step with the server; anything else means there is something to send. */
  hash: string;
  /** A write whose answer has not come back. */
  sent?: { id: string; base: Base };
  at: number;
}

const noteHash = (n: Note) => hashSeed(JSON.stringify([n.w, n.vi, n.en, n.example, n.pos, n.ctx, n.src]));
export const hashOf = (l: Local) => {
  const text = JSON.stringify([l.progress, l.settings, l.reading]);
  return `${text.length}:${hashSeed(text)}`;
};
export const baseOf = ({ progress: p, settings, reading }: Local): Base => ({
  bookmarks: p.bookmarks,
  notes: Object.fromEntries(p.notes.map((n) => [n.id, noteHash(n)])),
  days: p.days,
  session: p.session?.id ?? null,
  settings,
  reading: reading.attempts,
});

function mergeSession(l: Progress["session"], r: Progress["session"], base: Base | null, studying: boolean) {
  // Closed on the other device: what is left of it here has been answered there.
  if (!studying && l && l.id === base?.session && l.id !== r?.id) l = null;
  if (!r || studying) return l;
  // An answered step is further than the same step unanswered.
  const at = (s: ActiveSession) => (s.finished ? Infinity : s.index + (s.pending ? 0.5 : 0));
  if (l?.id === r.id) return at(r) > at(l) ? r : l;
  if (l && !l.finished) return l;
  // Take over a session begun on another device, unless it was closed here.
  return !r.finished && r.id !== base?.session && r.started > (l?.finished ?? 0) ? r : l;
}

function mergeNotes(l: Note[], r: Note[], base: Base | null, needed: Set<string>): Note[] {
  const theirs = new Map(r.map((n) => [n.id, n]));
  const mine = new Set(l.map((n) => n.id));
  const changed = (n: Note) => noteHash(n) !== base?.notes[n.id];
  // Gone on one side: it was removed there, unless it is new or was edited on the other, or a running session needs it.
  const stays = (n: Note) => changed(n) || needed.has(n.id);
  return [...l.flatMap((n) => (theirs.has(n.id) ? [changed(n) ? n : theirs.get(n.id)!] : stays(n) ? [n] : [])), ...r.filter((n) => !mine.has(n.id) && stays(n))];
}

function mergeDays(l: Progress["days"], r: Progress["days"], base: Base | null) {
  const out = { ...l };
  for (const [day, b] of Object.entries(r)) {
    const a = l[day];
    if (!a) {
      out[day] = b;
      continue;
    }
    const was = base?.days[day];
    // Both sides counted on from what they agreed on. Without that, the same work may be in both, so it is not added up.
    const both = (k: keyof DayStat) => (base ? Math.max(0, (a[k] ?? 0) + (b[k] ?? 0) - (was?.[k] ?? 0)) : Math.max(a[k] ?? 0, b[k] ?? 0));
    out[day] = { n: both("n"), r: both("r"), c: both("c"), t: both("t"), ...(a.s === undefined && b.s === undefined ? {} : { s: both("s") }) };
  }
  return out;
}

const union = <T>(l: T[], r: T[], key: (x: T) => string, time: (x: T) => number, max: number) => {
  const seen = new Set(l.map(key));
  const extra = r.filter((x) => !seen.has(key(x)));
  return extra.length ? [...l, ...extra].sort((a, b) => time(a) - time(b)).slice(-max) : l;
};

/** Progress made on two devices, as if it had been made on one. `studying`: a lesson is on screen and keeps its session. */
export function mergeProgress(l: Progress, r: Progress, base: Base | null, studying = false): Progress {
  const session = mergeSession(l.session, r.session, base, studying);
  const notes = mergeNotes(l.notes, r.notes, base, new Set(session && !session.finished ? session.steps.map((s) => s.id) : []));
  const kept = new Set(notes.map((n) => n.id));
  const alive = (id: string) => !isNoteId(id) || kept.has(id);
  const cards = { ...l.cards };
  for (const [id, c] of Object.entries(r.cards)) if (!cards[id] || (c.last ?? 0) > (cards[id].last ?? 0)) cards[id] = c;
  for (const id of Object.keys(cards)) if (!alive(id)) delete cards[id];
  const was = new Set(base?.bookmarks);
  const [mine, theirs] = [new Set(l.bookmarks), new Set(r.bookmarks)];
  return {
    ...l,
    cards,
    bookmarks: [...l.bookmarks.filter((id) => theirs.has(id) || !was.has(id)), ...r.bookmarks.filter((id) => !mine.has(id) && !was.has(id))].filter(alive),
    notes,
    days: mergeDays(l.days, r.days, base),
    typing: union(l.typing, r.typing, (x) => `${x.at}${x.mode}`, (x) => x.at, 500),
    session,
    mistakes: [...new Set([...l.mistakes, ...r.mistakes])].filter(alive).slice(0, 300),
    log: union(l.log, r.log, (x) => `${x.t}${x.id}`, (x) => x.t, 5000),
  };
}

/** What was changed here wins; on a new device everything comes from the account. */
export const mergeSettings = (l: Shared, r: Shared, base: Base | null) => Object.fromEntries(SHARED.map((k) => [k, base && l[k] !== base.settings[k] ? l[k] : r[k]])) as unknown as Shared;

/** The reading handed in first wins. In an unfinished one, answers changed here win and the rest come from the account. */
export function mergeReading(l: ReadingProgress, r: ReadingProgress, base: Base | null = null): ReadingProgress {
  const attempts = { ...l.attempts };
  for (const [key, a] of Object.entries(r.attempts)) {
    const mine = attempts[key];
    if (!mine || (a.submitted ?? Infinity) < (mine.submitted ?? Infinity)) attempts[key] = a;
    else if (mine.submitted === undefined) {
      const was = base?.reading?.[key]?.answers;
      const changed = Object.entries(mine.answers).filter(([i, x]) => x !== was?.[i]);
      attempts[key] = { ...a, assisted: mine.assisted || a.assisted, answers: { ...a.answers, ...Object.fromEntries(changed) } };
    }
  }
  return { version: 1, attempts };
}

export interface Device {
  /** Read again after every wait: the learner keeps going meanwhile. */
  read(): Local;
  apply(next: Local): void;
  meta(): Meta | null;
  keep(meta: Meta): void;
  studying(): boolean;
}
export interface Server {
  /** `save` is null if nothing changed since `rev`, or if there is nothing yet (rev 0). */
  get(rev: number): Promise<{ rev: number; save: Save | null }>;
  /** The new rev, or null if another device was faster. */
  put(rev: number, save: Save): Promise<number | null>;
}

/** Brings a device and the server in step: take what is new there, then send what is new here. */
export async function syncOnce(device: Device, server: Server, user: string): Promise<void> {
  for (let tries = 0; tries < 5; tries++) {
    const got = await server.get(device.meta()?.rev ?? 0);
    let meta = device.meta();
    if (meta && meta.user !== user) throw new Error("other_account");
    let local = device.read();
    const changed = !meta || meta.hash !== hashOf(local) || got.rev === 0;
    if (got.save) {
      const theirs = got.save;
      const base = meta?.sent && theirs.ids.includes(meta.sent.id) ? meta.sent.base : (meta?.base ?? null);
      const reset = meta?.reset ?? theirs.reset;
      const progress = reset === theirs.reset ? mergeProgress(local.progress, theirs.progress, base, device.studying()) : reset > theirs.reset ? local.progress : theirs.progress;
      device.apply({ progress, settings: mergeSettings(local.settings, theirs.settings, base), reading: mergeReading(local.reading, theirs.reading, base) });
      local = device.read();
      meta = { user, rev: got.rev, base: baseOf(theirs), reset: Math.max(reset, theirs.reset), ids: theirs.ids, hash: changed ? "" : hashOf(local), at: Date.now() };
    } else meta = { ...(meta ?? { user, base: null, reset: 0, ids: [], hash: "" }), rev: got.rev, at: Date.now() };
    device.keep(meta);
    if (!changed) return;
    const sent = { id: crypto.randomUUID(), base: baseOf(local) };
    const save: Save = { v: 1, ids: [...meta.ids, sent.id].slice(-20), reset: meta.reset, ...local };
    const hash = hashOf(local);
    device.keep({ ...meta, sent });
    const rev = await server.put(meta.rev, save);
    if (rev !== null) return device.keep({ user, rev, base: sent.base, reset: meta.reset, ids: save.ids, hash, at: Date.now() });
  }
  throw new Error("busy");
}
