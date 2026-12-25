import { isNoteId } from "../lib/notes";
import type { QuizKind, ReviewLog } from "../store/store";

/** What the browser and the Worker have to agree on about teams. */
export const NICK_MAX = 24;
export const TEAM_NAME_MAX = 40;
export const TEAM_SIZE = 30;
/** The team's weekly goal grows with the team, by this many words a member. */
export const GOAL_EACH = 40;
/** The most one person can earn in a day, however many answers arrive. */
export const DAY_MAX = 200;

export interface Member {
  id: string;
  nick: string;
  me: boolean;
  points: number;
  /** Points of the week before. */
  last: number;
}
/** `waiting` is for the leader's eyes only; `members` starts empty for someone still waiting to be let in. */
export interface Team {
  /** For the invite link; empty until you are let in. */
  code: string;
  name: string;
  /** Whether you are in it, or have only asked to be. */
  admitted: boolean;
  leader: boolean;
  members: Member[];
  waiting: { id: string; nick: string }[];
}
export type AccountState = { signedIn: false } | { signedIn: true; id: string; team: Team | null };

const DAY = 86400000;
// Weeks begin on Monday at 00:00 in Vietnam, for everyone. 5 January 1970 was a Monday.
const FIRST = 4 * DAY - 7 * 3600000;
export const weekOf = (t: number) => Math.floor((t - FIRST) / (7 * DAY));
export const dayOf = (t: number) => Math.floor((t - FIRST) / DAY);

/** Someone may study a word again the same day; only remembering it after a night's gap earns a point. */
const GAP = 8 * 3600000;

/** One graded answer on its way to the Worker. */
export type Answer = [word: string, t: number, grade: number, before: number, kind: QuizKind, ms: number];

/** The answers of the last eight days, enough for this week and the gap before it. Notes stay on the device. */
export const recent = (log: ReviewLog[], now = Date.now()): Answer[] => log.filter((l) => l.t > now - 8 * DAY && !isNoteId(l.id)).map((l) => [l.id, l.t, l.g, l.st, l.k, l.ms]);

const isAnswer = (a: unknown): a is Answer => Array.isArray(a) && a.length === 6 && typeof a[0] === "string" && typeof a[4] === "string" && [a[1], a[2], a[3], a[5]].every(Number.isFinite);

/**
 * The words that earned a point: remembered this week after a rest, in a question the app marks itself. "Recall" is left out, because there the learner is the judge.
 * Answers must be new since `since`, and given one at a time by someone who took the time to read. `t` is in the Worker's time.
 */
export function remembered(answers: unknown[], now: number, since: number): string[] {
  const week = weekOf(now);
  const before = new Map<string, number>();
  const out = new Set<string>();
  let last = -Infinity;
  for (const [id, t, g, st, k, ms] of answers.filter(isAnswer).sort((a, b) => a[1] - b[1])) {
    const honest = t <= now && ms >= 300 && t - last >= ms - 1000;
    const rested = t - (before.get(id) ?? -Infinity) >= GAP;
    last = t;
    before.set(id, t);
    if (honest && rested && t > since && st !== 0 && g > 1 && k !== "recall" && weekOf(t) === week) out.add(id);
  }
  return [...out];
}

/** A name as others will see it: one line, no control or direction characters. Null if nothing is left or it is too long. */
export function cleanName(value: unknown, max: number): string | null {
  if (typeof value !== "string" || value.length > 200) return null;
  const name = value.normalize("NFC").replace(/\s+/g, " ").replace(/\p{C}/gu, "").trim();
  return name && [...name].length <= max ? name : null;
}
