import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { atlasSample, bindAssets, relatedWords, wordIds, wordJsonLd, wordPage } from "./server";

const fromDisk = (reads: string[] = []) => ({
  fetch: async (url: string) => {
    reads.push(url);
    return new Response(readFileSync(`public${new URL(url).pathname}`));
  },
});

test("a word keeps its page when its chunk cannot be read, and the failure is not cached", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const fetch of [async () => new Response("busy", { status: 503 }), async () => new Response("<!doctype html>"), () => Promise.reject(new Error("offline"))]) {
    bindAssets({ fetch });
    const w = (await wordPage("library"))!;
    assert.deepEqual([w.word, w.uk, w.cefr, w.topic, w.img, w.next?.id], ["library", "/ˈlaɪbrəri/", "A1", "education", "/atlas/img/library.webp", "thursday"]);
    assert.deepEqual(w.senses, [{ pos: "", vi: "n. thư viện", en: "" }]);
    assert.deepEqual([w.ex, w.col, w.prev], [[], [], undefined]);
  }
  bindAssets(fromDisk());
  assert.equal((await wordPage("library"))!.senses.length, 2);
  assert.equal(await wordPage("zzzznotaword"), undefined);
  assert.equal(await wordPage("u:salt"), undefined);
});

test("chunks are read once while cached, and the cache is bounded", async () => {
  const reads: string[] = [];
  bindAssets(fromDisk(reads));
  const ids = wordIds();
  await wordPage(ids[1000]);
  await wordPage(ids[1099]);
  assert.deepEqual(reads.map((u) => new URL(u).pathname), ["/atlas/entries/10.json"]);
  for (let n = 11; n < 19; n++) await wordPage(ids[n * 100]);
  await wordPage(ids[1000]);
  assert.equal(reads.length, 10, "eight newer chunks push the oldest one out");
  assert.equal((await wordPage(ids.at(-1)!))!.next, undefined);
});

test("related words link only to other words in the atlas", () => {
  assert.deepEqual(relatedWords(["Strong (adj.)", "librarian-ish (n.)", "library"], "library"), [{ label: "Strong (adj.)", id: "strong" }, { label: "librarian-ish (n.)" }, { label: "library" }]);
});

test("JSON-LD cannot close its script element and still parses to the same text", () => {
  const json = wordJsonLd({ id: "a b", word: "</script><b>", senses: [{ pos: "n.", vi: "x", en: "<!--" }], img: null });
  assert.doesNotMatch(json, /</);
  const data = JSON.parse(json);
  assert.deepEqual([data["@type"], data.name, data.description, data.url], ["DefinedTerm", "</script><b>", "x: <!--", "https://stella.lyngocvu.tech/atlas/a%20b"]);
});

test("the Atlas page links one word per chunk", () => {
  const { words, count } = atlasSample();
  assert.equal(words.length, Math.ceil(count / 100));
  assert.equal(words[0].id, wordIds()[0]);
});
