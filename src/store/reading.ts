import { useSyncExternalStore } from "react";
import { tr } from "../i18n";
import { contentVersion, GAP_MAX_CHARS, gradeReading, validAnswer, type ReadingAnswer, type ReadingPassage } from "../lib/reading";

export interface ReadingAttempt {
  passageId: string;
  version: string;
  answers: Record<string, ReadingAnswer>;
  assisted: boolean;
  started: number;
  submitted?: number;
  correct?: number;
}
export interface ReadingProgress { version: 1; attempts: Record<string, ReadingAttempt> }
const KEY = "stella:reading:v1";
const empty = (): ReadingProgress => ({ version: 1, attempts: {} });
export const readingKey = (p: ReadingPassage) => `${p.id}:${contentVersion(p)}`;

const isRecord = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v);
const storedAnswer = ([k, n]: [string, ReadingAnswer]) => /^\d+$/.test(k) && (typeof n === "string" ? n.length <= GAP_MAX_CHARS : Number.isInteger(n) && n >= 0 && n <= 20);
const validResult = (a: ReadingAttempt) => Number.isFinite(a.submitted) && a.submitted! >= 0 && Number.isInteger(a.correct) && a.correct! >= 0 && a.correct! <= Object.keys(a.answers).length;
const validAttempt = (key: string, a: ReadingAttempt) =>
  !!a && typeof a.passageId === "string" && typeof a.version === "string" && key === `${a.passageId}:${a.version}` &&
  Number.isFinite(a.started) && a.started >= 0 && typeof a.assisted === "boolean" && isRecord(a.answers) && Object.entries(a.answers).every(storedAnswer) &&
  (a.submitted === undefined || validResult(a));

export function sanitizeReading(value: unknown, passages: ReadingPassage[] = []): ReadingProgress {
  if (!value || typeof value !== "object") throw new Error(tr("reading_err_invalid_backup"));
  const v = value as ReadingProgress;
  if (v.version !== 1 || !isRecord(v.attempts)) throw new Error(tr("reading_err_unsupported_backup"));
  if (!Object.entries(v.attempts).every(([key, a]) => validAttempt(key, a))) throw new Error(tr("reading_err_invalid_attempt"));
  for (const p of passages) {
    const a = v.attempts[readingKey(p)];
    if (!a) continue;
    if (Object.entries(a.answers).some(([i, answer]) => !p.questions[Number(i)] || !validAnswer(p.questions[Number(i)], answer)) ||
      (a.submitted !== undefined && gradeReading(p, a.answers) !== a.correct)) throw new Error(tr("reading_err_invalid_answer"));
  }
  return JSON.parse(JSON.stringify(v));
}

export function recordAnswer(progress: ReadingProgress, p: ReadingPassage, index: number, answer: ReadingAnswer): ReadingProgress {
  const key = readingKey(p), prev = progress.attempts[key];
  if (prev?.submitted !== undefined || !p.questions[index] || !validAnswer(p.questions[index], answer)) return progress;
  const a = prev ?? { passageId: p.id, version: contentVersion(p), answers: {}, assisted: false, started: Date.now() };
  return { ...progress, attempts: { ...progress.attempts, [key]: { ...a, answers: { ...a.answers, [index]: answer } } } };
}

export function submitReading(progress: ReadingProgress, p: ReadingPassage): ReadingProgress {
  const key = readingKey(p), a = progress.attempts[key];
  if (!a || a.submitted !== undefined) return progress;
  const correct = gradeReading(p, a.answers);
  return { ...progress, attempts: { ...progress.attempts, [key]: { ...a, correct, submitted: Math.max(Date.now(), a.started) } } };
}

let library: ReadingPassage[] = [];
let data = empty();
let error = "";
try { const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY); if (raw) data = sanitizeReading(JSON.parse(raw)); } catch { error = tr("reading_err_load"); }
const listeners = new Set<() => void>();
function save(next: ReadingProgress) {
  try {
    if (error) return;
    const stored = localStorage.getItem(KEY);
    const latest = stored ? sanitizeReading(JSON.parse(stored), library) : empty();
    if (JSON.stringify(latest) !== JSON.stringify(data)) {
      data = latest;
      error = tr("reading_err_other_tab");
    } else {
      localStorage.setItem(KEY, JSON.stringify(next));
      data = next;
    }
  } catch { error = tr("reading_err_save"); }
  listeners.forEach((l) => l());
}
function take(raw: string | null) {
  try { data = raw ? sanitizeReading(JSON.parse(raw), library) : empty(); error = ""; } catch { error = tr("reading_err_other_tab_invalid"); }
  listeners.forEach((l) => l());
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => e.key === KEY && take(e.newValue));
  // A page brought back by Back heard nothing from the pages after it.
  window.addEventListener("pageshow", (e) => e.persisted && take(localStorage.getItem(KEY)));
}

export function useReadingProgress() {
  const progress = useSyncExternalStore(readingStore.subscribe, () => data);
  return { progress, error: useSyncExternalStore(readingStore.subscribe, () => error) };
}
export const readingStore = {
  status: () => ({ progress: data, error }),
  library(passages: ReadingPassage[]) {
    library = passages;
    try { sanitizeReading(data, library); } catch (e) { error = (e as Error).message; }
    listeners.forEach((l) => l());
  },
  answer: (p: ReadingPassage, i: number, a: ReadingAnswer) => save(recordAnswer(data, p, i, a)),
  submit: (p: ReadingPassage) => save(submitReading(data, p)),
  assist(p: ReadingPassage) {
    const key = readingKey(p), a = data.attempts[key];
    if (a?.submitted !== undefined) return;
    save({ ...data, attempts: { ...data.attempts, [key]: { ...(a ?? { passageId: p.id, version: contentVersion(p), answers: {}, started: Date.now() }), assisted: true } } });
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  /** Take over progress that already contains this device's own. */
  adopt(next: ReadingProgress) {
    if (JSON.stringify(next) !== JSON.stringify(data)) save(sanitizeReading(next, library));
  },
  export: () => error ? localStorage.getItem(KEY) ?? JSON.stringify(data, null, 2) : JSON.stringify(data, null, 2),
  import(text: string) {
    const imported = sanitizeReading(JSON.parse(text), library);
    const attempts = { ...data.attempts };
    for (const [key, a] of Object.entries(imported.attempts)) if (!attempts[key]) attempts[key] = a;
    save({ version: 1, attempts });
  },
};
