import assert from "node:assert/strict";
import { test } from "node:test";
import { gap, normalize, splitHighlight, splitPair } from "./text";

test("highlights the headword and common inflections", () => {
  assert.deepEqual(splitHighlight("Training with a friend motivates me.", "motivate")?.[1], "motivates");
  assert.deepEqual(splitHighlight("She studied hard.", "study")?.[1], "studied");
  assert.deepEqual(splitHighlight("We got a day off today.", "day off")?.[1], "day off");
  assert.equal(splitHighlight("Nothing here.", "salt"), null);
});

test("does not match inside longer unrelated words", () => {
  assert.equal(splitHighlight("The cartoon was funny.", "art"), null);
});

test("gaps the sentence for cloze questions", () => {
  const g = gap("I refused the extra money as a matter of principle.", "principle");
  assert.equal(g?.hidden, "principle");
  assert.equal(g?.after, ".");
});

test("cloze blanks the inflected form so the typed answer matches the audio", () => {
  assert.equal(gap("The sun shone through my bedroom window.", "shine")?.hidden, "shone");
  assert.equal(gap("My grandfather is learning to swim.", "learn")?.hidden, "learning");
});

test("normalizes typography from mobile keyboards", () => {
  assert.equal(normalize("  Don’t  "), "don't");
});

test("splits Vietnamese collocations and omits legacy Chinese translations", () => {
  assert.deepEqual(splitPair(" in principle｜ về nguyên tắc "), { en: "in principle", zh: "về nguyên tắc", vi: "về nguyên tắc" });
  assert.deepEqual(splitPair("in principle｜原则上"), { en: "in principle", zh: "", vi: "" });
});

test("the word itself is blanked before a longer one that starts the same", () => {
  assert.equal(gap("The soup was so hot that I had to wait.", "so")?.before, "The soup was ");
});
