import { isNoteId } from "../lib/notes";
import type { ReviewLog } from "../store/store";

/** What the browser and the Worker have to agree on about teams. */
export const NICK_MAX = 24;
export const TEAM_NAME_MAX = 40;
export const TEAM_SIZE = 30;
/** The team's weekly goal grows with the team, by this many words a member. */
export const GOAL_EACH = 50;

export interface Member {
  nick: string;
  me: boolean;
  points: number;
  /** Points of the week before. */
  last: number;
}
export type AccountState = { signedIn: false } | { signedIn: true; team: { code: string; name: string; members: Member[] } | null };

const DAY = 86400000;
// Weeks begin on Monday at 00:00 in Vietnam, for everyone. 5 January 1970 was a Monday.
const FIRST = 4 * DAY - 7 * 3600000;
export const weekOf = (t: number) => Math.floor((t - FIRST) / (7 * DAY));

/** Someone may study a word again the same day; only remembering it after a night's gap earns a point. */
const GAP = 8 * 3600000;

/** The words that earned a point this week, each with the time it was first remembered. Notes stay on the device. */
export function remembered(log: ReviewLog[], now = Date.now()): [word: string, t: number][] {
  const week = weekOf(now);
  const before = new Map<string, number>();
  const out = new Map<string, number>();
  for (const { id, t, g, st } of log) {
    const rested = t - (before.get(id) ?? -Infinity) >= GAP;
    before.set(id, t);
    if (st !== 0 && g > 1 && rested && weekOf(t) === week && !out.has(id) && !isNoteId(id)) out.set(id, t);
  }
  return [...out];
}

/** A name as others will see it: one line, no control or direction characters. Null if nothing is left or it is too long. */
export function cleanName(value: unknown, max: number): string | null {
  if (typeof value !== "string" || value.length > 200) return null;
  const name = value.normalize("NFC").replace(/\s+/g, " ").replace(/\p{C}/gu, "").trim();
  return name && [...name].length <= max ? name : null;
}
