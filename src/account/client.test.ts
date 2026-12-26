import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import type { Save } from "./merge";

// Just enough of a browser for the real stores.
const disk = new Map<string, string>();
const page = new EventTarget();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) },
  window: Object.assign(page, { setTimeout, clearTimeout }),
  document: new EventTarget(),
  location: { pathname: "/", search: "" },
});
registerHooks({
  resolve: (name, context, next) =>
    name === "next/navigation" ? { url: "data:text/javascript,export const usePathname=0,useRouter=0,useSearchParams=0", shortCircuit: true } : next(name, context),
});
const { pack, sync, unpack, vacate } = await import("./client");
const { readingStore } = await import("../store/reading");
const { bumpDay, dayKey, defaultSettings, emptyProgress, store } = await import("../store/store");

const DATASET = "word-atlas-open";
const today = () => store.get().progress.days[dayKey()]?.r;
const attempt = (passageId: string) => ({ passageId, version: "1", answers: {}, assisted: false, started: 1, submitted: 2, correct: 0 });

test("readings that cannot be kept here are not wiped from the account, and nothing is counted twice", async () => {
  const save: Save = { v: 1, ids: [], reset: 0, progress: bumpDay(emptyProgress(DATASET), { r: 5 }), settings: defaultSettings, reading: { version: 1, attempts: { "p:1": attempt("p") } } };
  let kept = await pack(save);
  let rev = 1;
  globalThis.fetch = async (_url, init) => {
    if (init?.method === "PUT") [kept, rev] = [init.body as string, rev + 1];
    return Response.json({ rev, data: kept });
  };
  disk.set("stella:account", "me");
  store.useDataset(DATASET);
  // Another page wrote readings that this one has not heard of, so it must not write its own.
  const theirs = JSON.stringify({ version: 1, attempts: { "q:1": attempt("q") } });
  disk.set("stella:reading:v1", theirs);
  await assert.rejects(sync(), /storage/);
  assert.deepEqual(Object.keys(((await unpack(kept)) as Save).reading.attempts), ["p:1"]);
  assert.equal(today(), undefined);

  page.dispatchEvent(Object.assign(new Event("storage"), { key: "stella:reading:v1", newValue: theirs }));
  assert.equal(readingStore.status().error, "");
  await sync();
  assert.deepEqual(Object.keys(((await unpack(kept)) as Save).reading.attempts).sort(), ["p:1", "q:1"]);
  assert.equal(today(), 5);

  await vacate();
  assert.deepEqual([today(), readingStore.status().progress.attempts, disk.get("stella:sync")], [undefined, {}, undefined]);
});

test("a page brought back by Back takes what later pages saved before it writes again", () => {
  store.useDataset(DATASET);
  const later = bumpDay(store.get().progress, { r: 7 });
  disk.set(`word-atlas:v2:${DATASET}`, JSON.stringify(later));
  page.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  assert.equal(today(), later.days[dayKey()].r);
});

test("while storage is full, trying again does not count the other device's answers again", async () => {
  const mine = bumpDay(emptyProgress(DATASET), { r: 5 });
  const saved = (r: number): Save => ({ v: 1, ids: [], reset: 0, progress: bumpDay(emptyProgress(DATASET), { r }), settings: defaultSettings, reading: { version: 1, attempts: {} } });
  let kept = await pack(saved(5));
  let rev = 1;
  globalThis.fetch = async (_url, init) => {
    if (init?.method === "PUT") [kept, rev] = [init.body as string, rev + 1];
    return Response.json({ rev, data: kept });
  };
  disk.set(`word-atlas:v2:${DATASET}`, JSON.stringify(mine));
  store.useDataset(DATASET);
  await sync();
  assert.equal(today(), 5);
  [kept, rev] = [await pack(saved(10)), rev + 1];
  const { setItem } = localStorage;
  localStorage.setItem = (k, v) => {
    if (k.startsWith("word-atlas:v2")) throw new Error("full");
    setItem(k, v);
  };
  for (let i = 0; i < 3; i++) await assert.rejects(sync(), /storage/);
  localStorage.setItem = setItem;
  await sync();
  assert.equal(today(), 10);
});

test("a page brought back by Back takes the readings that later pages saved", () => {
  const theirs = { version: 1, attempts: { "z:1": attempt("z") } };
  disk.set("stella:reading:v1", JSON.stringify(theirs));
  page.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  assert.deepEqual(readingStore.status(), { progress: theirs, error: "" });
});
