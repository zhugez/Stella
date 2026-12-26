import assert from "node:assert/strict";
import { test } from "node:test";
import { makeNote } from "../lib/notes";
import { defaultSettings, emptyProgress, type ActiveSession, type Progress } from "../store/store";
import { mergeReading, shared, syncOnce, type Device, type Local, type Meta, type Save, type Server } from "./merge";

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const card = (last: number) => ({ due: last + 1, s: 3, d: 5, el: 0, sd: 1, ls: 0, reps: 1, lapses: 0, st: 2 as const, last, seen: 1 });

class Laptop implements Device {
  local: Local = { progress: emptyProgress("word-atlas-open"), settings: shared(defaultSettings), reading: { version: 1, attempts: {} } };
  saved: Meta | null = null;
  busy = false;
  read = () => this.local;
  apply = (next: Local) => void (this.local = next);
  meta = () => this.saved;
  keep = (m: Meta) => void (this.saved = copy({ ...m, reset: Math.max(m.reset, this.saved?.reset ?? 0) }));
  studying = () => this.busy;
  set(patch: Partial<Progress>) {
    this.local = { ...this.local, progress: { ...this.local.progress, ...patch } };
  }
  get p() {
    return this.local.progress;
  }
  learn(id: string, t: number) {
    const d = this.p.days.today ?? { n: 0, r: 0, c: 0, t: 0 };
    this.set({ cards: { ...this.p.cards, [id]: card(t) }, days: { ...this.p.days, today: { ...d, r: d.r + 1 } }, log: [...this.p.log, { id, t, k: "listen", g: 3, ms: 1, st: 2 }] });
  }
  replace(patch: Partial<Progress>, t: number) {
    this.local = { ...this.local, progress: { ...emptyProgress("word-atlas-open"), ...patch } };
    if (this.saved) this.saved = { ...this.saved, reset: Math.max(t, this.saved.reset + 1) };
  }
}
class Cloud implements Server {
  rev = 0;
  text = "";
  writes = 0;
  /** Called at every step; may throw, as a network does. */
  weather: (when: "get" | "put" | "answer") => void = () => {};
  async get(rev: number) {
    this.weather("get");
    return { rev: this.rev, save: this.rev && this.rev !== rev ? (JSON.parse(this.text) as Save) : null };
  }
  async put(rev: number, save: Save) {
    this.weather("put");
    if (rev !== this.rev) return null;
    this.text = JSON.stringify(save);
    this.writes++;
    this.rev++;
    this.weather("answer");
    return this.rev;
  }
}
const setup = async () => {
  const cloud = new Cloud();
  const [a, b] = [new Laptop(), new Laptop()];
  const sync = (d: Laptop) => syncOnce(d, cloud, "me");
  await sync(a);
  await sync(b);
  return { cloud, a, b, sync };
};

test("a new device gets everything, and what it already had is kept", async () => {
  const cloud = new Cloud();
  const [a, b] = [new Laptop(), new Laptop()];
  a.learn("one", 10);
  a.local = { ...a.local, settings: { ...a.local.settings, name: "An", dailyNew: 20 } };
  b.learn("two", 20);
  await syncOnce(a, cloud, "me");
  await syncOnce(b, cloud, "me");
  await syncOnce(a, cloud, "me");
  assert.deepEqual(Object.keys(a.p.cards).sort(), ["one", "two"]);
  assert.deepEqual(copy(a.p), { ...copy(b.p), cards: copy(a.p.cards) });
  assert.deepEqual([b.local.settings.name, b.local.settings.dailyNew], ["An", 20]);
  const { writes } = cloud;
  for (const d of [a, b, a, b]) await syncOnce(d, cloud, "me");
  assert.equal(cloud.writes, writes, "devices in step send nothing");
  await assert.rejects(syncOnce(a, cloud, "someone else"), /other_account/);
});

test("removing and editing travel too, and the newest review wins", async () => {
  const { a, b, sync } = await setup();
  const [salt, rust] = [makeNote("salt", "muối"), makeNote("rust", "gỉ sét")];
  a.set({ bookmarks: ["x", "y"], notes: [salt, rust], cards: { one: card(5), [salt.id]: card(5) } });
  await sync(a);
  await sync(b);
  a.set({ bookmarks: ["y"], notes: [rust], cards: { one: card(9) } });
  b.set({ bookmarks: ["z", "x", "y"], notes: [salt, { ...rust, vi: "rỉ sét" }], cards: { ...b.p.cards, one: card(7) } });
  await sync(a);
  await sync(b);
  await sync(a);
  for (const d of [a, b]) {
    assert.deepEqual([...d.p.bookmarks].sort(), ["y", "z"]);
    assert.deepEqual(d.p.notes.map((n) => n.vi), ["rỉ sét"]);
    assert.deepEqual(copy(d.p.cards), { one: card(9) }, "the removed note took its card along");
  }
});

test("a reset empties the other device too, and signing in again does not", async () => {
  const { a, b, sync } = await setup();
  a.learn("one", 10);
  await sync(a);
  await sync(b);
  b.learn("two", 11);
  a.replace({}, 100);
  await sync(a);
  await sync(b);
  assert.deepEqual([a.p.cards, b.p.cards, b.p.days], [{}, {}, {}]);
  b.learn("three", 200);
  await sync(b);
  await sync(a);
  assert.deepEqual(Object.keys(a.p.cards), ["three"]);
  const c = new Laptop();
  c.learn("four", 5);
  await sync(c);
  assert.deepEqual(Object.keys(c.p.cards).sort(), ["four", "three"]);
});

test("a session moves on, but never under a lesson that is on screen", async () => {
  const { a, b, sync } = await setup();
  const note = makeNote("salt", "muối");
  const s = (index: number, finished?: number): ActiveSession => ({ id: "s1", started: 1, steps: [{ id: note.id, kind: "intro" }], index, finished, graded: {}, newIds: [], reviewIds: [] });
  a.set({ session: s(3), notes: [note] });
  await sync(a);
  await sync(b);
  assert.equal(b.p.session?.index, 3);
  a.set({ notes: [] });
  await sync(a);
  await sync(b);
  assert.equal(b.p.notes.length, 1, "a running session keeps its note");
  b.set({ session: s(5, 50) });
  await sync(b);
  a.busy = true;
  await sync(a);
  assert.equal(a.p.session?.index, 3);
  b.learn("x", 60);
  await sync(b);
  a.busy = false;
  await sync(a);
  assert.equal(a.p.session?.finished, 50);
  a.set({ session: null });
  await sync(a);
  await sync(b);
  await sync(a);
  assert.equal(a.p.session, null);
});

test("readings: finished beats unfinished, then more answers", () => {
  const at = (n: number, submitted?: number) => ({ passageId: "p", version: "1", assisted: false, started: 1, answers: Object.fromEntries(Array.from({ length: n }, (_, i) => [i, 0])), submitted });
  const got = mergeReading({ version: 1, attempts: { x: at(3), y: at(1, 9), z: at(2) } }, { version: 1, attempts: { x: at(2, 8), y: at(4), z: at(3), w: at(1) } });
  assert.deepEqual(Object.entries(got.attempts).map(([k, a]) => [k, Object.keys(a.answers).length, a.submitted]), [["x", 2, 8], ["y", 1, 9], ["z", 3, undefined], ["w", 1, undefined]]);
});

test("an unfinished reading takes up what was answered on either device", async () => {
  const { a, b, sync } = await setup();
  const answer = (d: Laptop, answers: Record<string, string | number>, done?: { submitted: number; correct: number }) =>
    (d.local = { ...d.local, reading: { version: 1, attempts: { p: { passageId: "p", version: "1", assisted: false, started: 1, answers: { ...d.local.reading.attempts.p?.answers, ...answers }, ...done } } } });
  const both = () => [a, b].map((d) => copy(d.local.reading.attempts.p.answers));
  answer(a, { 0: "c" });
  await sync(a);
  await sync(b);
  answer(a, { 0: "cat" });
  await sync(a);
  await sync(b);
  assert.deepEqual(both(), [{ 0: "cat" }, { 0: "cat" }], "a corrected answer travels");
  answer(a, { 1: 3 });
  answer(b, { 2: 0 });
  for (const d of [a, b, a]) await sync(d);
  assert.deepEqual(both(), [{ 0: "cat", 1: 3, 2: 0 }, { 0: "cat", 1: 3, 2: 0 }]);
  answer(a, {}, { submitted: 20, correct: 1 });
  answer(b, { 1: 2 }, { submitted: 30, correct: 2 });
  for (const d of [a, b, a]) await sync(d);
  assert.deepEqual([a, b].map((d) => d.local.reading.attempts.p.submitted), [20, 20], "handed in on both: the first one counts");
});

test("a word answered on one device is not asked again on the other", async () => {
  const { a, b, sync } = await setup();
  const s: ActiveSession = { id: "s1", started: 1, steps: [{ id: "x", kind: "listen" }], index: 0, graded: {}, newIds: [], reviewIds: [] };
  a.set({ session: s });
  await sync(a);
  await sync(b);
  a.set({ session: { ...s, graded: { x: 3 }, pending: { correct: true, value: "x" } } });
  await sync(a);
  await sync(b);
  assert.equal(b.p.session?.pending?.correct, true);
  await sync(a);
  assert.equal(a.p.session?.pending?.correct, true);
});

test("three devices on a bad network lose nothing and count nothing twice", async () => {
  for (let seed = 1; seed <= 300; seed++) {
    let x = seed * 7919;
    const roll = (n: number) => (x = (x * 48271) % 2147483647) % n;
    const cloud = new Cloud();
    const devices = [new Laptop(), new Laptop(), new Laptop()];
    for (const d of devices) await syncOnce(d, cloud, "me");
    const learned = new Map<string, number>();
    let reviews = 0;
    let marked = new Set<string>();
    const learn = (d: Laptop) => {
      const [id, t] = [`w${roll(12)}`, 1000 + ++reviews];
      d.learn(id, t);
      learned.set(id, t);
    };
    for (let i = 0; i < 40; i++) {
      const d = devices[roll(3)];
      if (roll(2)) learn(d);
      if (!roll(4)) {
        const id = `b${i}`;
        d.set({ bookmarks: [id, ...d.p.bookmarks] });
        marked.add(id);
      }
      if (!roll(6) && d.p.bookmarks.length) {
        const gone = d.p.bookmarks[roll(d.p.bookmarks.length)];
        d.set({ bookmarks: d.p.bookmarks.filter((b) => b !== gone) });
        marked = new Set([...marked].filter((b) => b !== gone));
      }
      // Requests get lost, answers get lost, and the learner goes on while they are under way.
      cloud.weather = () => {
        if (!roll(5)) learn(d);
        if (!roll(4)) throw new Error("offline");
      };
      await syncOnce(d, cloud, "me").catch((e: Error) => assert.equal(e.message, "offline"));
    }
    cloud.weather = () => {};
    for (const d of [...devices, ...devices]) await syncOnce(d, cloud, "me");
    for (const d of devices) {
      assert.deepEqual(Object.fromEntries(Object.entries(d.p.cards).map(([id, c]) => [id, c.last])), Object.fromEntries([...learned].filter(([id]) => d.p.cards[id])), `cards, seed ${seed}`);
      assert.equal(Object.keys(d.p.cards).length, learned.size);
      assert.equal(d.p.days.today?.r ?? 0, reviews, `reviews, seed ${seed}`);
      assert.equal(d.p.log.length, reviews);
      assert.deepEqual([...d.p.bookmarks].sort(), [...marked].sort(), `bookmarks, seed ${seed}`);
    }
  }
});

test("a lesson finished and closed on one device is not left open on the other", async () => {
  const { a, b, sync } = await setup();
  a.set({ session: { id: "s1", started: 1, steps: [{ id: "x", kind: "intro" }], index: 0, graded: {}, newIds: [], reviewIds: [] } });
  await sync(a);
  await sync(b);
  assert.equal(b.p.session?.id, "s1");
  a.set({ session: null });
  await sync(a);
  await sync(b);
  assert.equal(b.p.session, null);
  await sync(a);
  assert.equal(a.p.session, null);
});
