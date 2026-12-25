import { isNoteId } from "../lib/notes";
import { hashSeed } from "../lib/text";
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
  /** The one they chose, or -1. `animalsOf` knows what everyone ends up with. */
  animal: number;
}
/** `waiting` is for the leader's eyes only; someone still waiting to be let in finds only themselves in `members`. */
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
/** Where someone stands in the race: whom to catch (and with how many words), or who is behind the leader. */
export type Standing = { at: "start" | "alone" } | { at: "chase" | "lead" | "even"; nick: string; n: number };
export function standing(members: Member[]): Standing {
  const me = members.find((m) => m.me);
  const others = members.filter((m) => !m.me);
  if (!me || !others.length) return { at: "alone" };
  if (members.every((m) => !m.points)) return { at: "start" };
  const ahead = others.filter((m) => m.points > me.points).sort((a, b) => a.points - b.points)[0];
  if (ahead) return { at: "chase", nick: ahead.nick, n: ahead.points - me.points + 1 };
  const next = others.sort((a, b) => b.points - a.points)[0];
  return { at: next.points === me.points ? "even" : "lead", nick: next.nick, n: me.points - next.points };
}
/** Places on the mountain. */
export const CAMPS = 8;
/** The camp each one has reached, given at most `CAMPS` scores, best first; -1 without points. Nobody shares one, and nobody stands above a better score. */
export function campsOf(points: number[]): number[] {
  // Early in the week a handful of words should not reach the top yet.
  const top = Math.max(GOAL_EACH, points[0] ?? 0);
  const climbing = points.filter((p) => p > 0).length;
  let above = CAMPS;
  return points.map((p, i) => (i < climbing ? (above = Math.max(climbing - 1 - i, Math.min(above - 1, Math.round((p / top) * (CAMPS - 1))))) : -1));
}

export const ANIMALS = 20;
export const isAnimal = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < ANIMALS;
/** Everyone's animal: the one they chose, else one that comes from their id and that nobody has, as long as there are enough. */
export function animalsOf(members: Pick<Member, "id" | "animal">[]): Map<string, number> {
  const out = new Map(members.filter((m) => isAnimal(m.animal)).map((m) => [m.id, m.animal]));
  const uses = Array.from({ length: ANIMALS }, (_, n) => [...out.values()].filter((x) => x === n).length);
  for (const { id } of members.filter((m) => !out.has(m.id)).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    let n = hashSeed(id) % ANIMALS;
    while (uses[n] > Math.min(...uses)) n = (n + 1) % ANIMALS;
    uses[n]++;
    out.set(id, n);
  }
  return out;
}
export type AccountState = { signedIn: false } | { signedIn: true; id: string; team: Team | null };

const DAY = 86400000;
// Weeks begin on Monday at 00:00 in Vietnam, for everyone. 5 January 1970 was a Monday.
const FIRST = 4 * DAY - 7 * 3600000;
export const weekOf = (t: number) => Math.floor((t - FIRST) / (7 * DAY));
export const dayOf = (t: number) => Math.floor((t - FIRST) / DAY);
/** Days until the points start over, today included. */
export const daysLeft = (t: number) => 7 - (dayOf(t) % 7);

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
