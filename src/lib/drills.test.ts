import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import type { Entry } from "../atlas/types";
import type { Progress } from "../store/store";
import { baseForms, hashSeed, headwordPattern } from "./text";
import * as drills from "./drills";
import { clozeTarget, collocationQuestion, familyQuestion, gapCorrect, listeningGaps, paraphraseQuestion, parseFamily, passage, sentenceCheck, weakWords } from "./drills";
import { accepts, canon, twinOf } from "./spelling";
import { same } from "./typing";

const card = (lapses: number, d = 5) => ({ due: 0, s: 1, d, el: 0, sd: 0, ls: 0, reps: 1, lapses, st: 2 as const, seen: 0 });

const entry = (id: string, col: string[], ex = "", pos = "v.", syn: string[] = [], ant: string[] = []): Entry =>
  ({ id, w: id, uk: "", us: "", senses: [{ pos, zh: "", en: "" }], ex: ex ? [{ en: ex, zh: "" }] : [], col, fam: [], syn, ant, tip: "", cefr: "B1", topic: "education", m: 0 }) as Entry;

const progress = (cards: Record<string, ReturnType<typeof card>>) => ({ cards } as unknown as Progress);

test("weak words rank by lapses, then difficulty, and skip clean cards", () => {
  const p = progress({ a: card(1), b: card(3), c: card(0), d: card(3, 8), e: card(2) });
  assert.deepEqual(weakWords(p, 3), ["d", "b", "e"]);
  assert.deepEqual(weakWords(progress({ c: card(0) })), []);
});

test("collocation question masks headword and excludes synonyms/duplicates", () => {
  const target = entry("run", ["run a risk｜liều lĩnh", "run out of｜hết"]);
  const syn = entry("sprint", ["sprint ahead｜lao nhanh"], "", "v.", ["run"]);
  const o1 = entry("carry", ["carry out｜thực hiện"], "", "v.");
  const o2 = entry("break", ["break down｜hỏng"], "", "v.");
  const o3 = entry("take", ["take off｜cất cánh"], "", "v.");
  const dup = entry("walk", ["walk a risk｜liều"], "", "v."); // frame "___ a risk" equals target frame
  const pool = [target, syn, o1, o2, o3, dup];
  const q = collocationQuestion(target, pool, 1);
  assert.ok(q);
  assert.equal(q.options.length, 4);
  assert.ok(q.options.includes(q.answer));
  assert.ok(["___ a risk", "___ out of"].includes(q.answer));
  assert.ok(q.full === "run a risk" || q.full === "run out of");
  assert.ok(q.gloss.length > 0);
  // No option contains the target headword
  assert.equal(headwordPattern(target.w).test(q.options.join(" ")), false);
  // Every option contains "___"
  assert.ok(q.options.every((o) => o.includes("___")));
  // Synonym entry never supplied a distractor
  assert.ok(!q.options.includes("___ ahead"));
  // Duplicate frame was excluded
  assert.equal(q.options.filter((o) => o === "___ a risk").length, q.answer === "___ a risk" ? 1 : 0);
});

test("collocation question needs three usable distractors", () => {
  const target = entry("run", ["run a risk｜liều lĩnh"]);
  assert.equal(collocationQuestion(target, [target, entry("x", ["carry out｜thực hiện"])], 1), null);
  assert.equal(collocationQuestion(entry("none", []), [target], 1), null);
});

test("passage keeps only sentences long enough to read with a highlightable headword", () => {
  const long = "Training with a friend motivates me to keep going every single week.";
  const keep = entry("friend", [], long);
  // Real dataset entry: the headword carries a variant, so the sentence has nothing to highlight.
  const variant = { ...entry("cheque/check", [], "My grandmother sent me a cheque for my birthday.") };
  const list = passage([keep, entry("b", [], "Too short."), entry("c", []), variant], 6);
  assert.deepEqual(
    list.map((e) => e.id),
    ["friend"],
  );
});

test("cloze asks for the form in the sentence, and grading accepts it", () => {
  const shine = entry("shine", [], "The sun shone through my bedroom window.");
  const learn = entry("learn", [], "My grandfather is learning to swim at the local pool.");
  const absent = entry("bicycle", [], "The museum opens at nine.");
  const twice = entry("hearing", [], "His hearing improved after he received a hearing aid.");
  assert.equal(clozeTarget(shine), "shone");
  assert.equal(clozeTarget(learn), "learning");
  assert.equal(clozeTarget(absent), null);
  assert.equal(clozeTarget(twice), null);
  assert.ok(same("shone", clozeTarget(shine)!));
  assert.ok(!same("shine", clozeTarget(shine)!));
});

const word = (id: string, o: Partial<Entry> = {}, pos = "adj."): Entry => ({ ...entry(id, [], "", pos), ...o }) as Entry;
const ex = (...en: string[]) => en.map((s) => ({ en: s, zh: "" }));

test("paraphrase question prefers the IELTS sentence and offers a synonym among clean distractors", () => {
  const target = word("strong", { syn: ["powerful", "sturdy"], ant: ["weak"], ex: ex("He is strong.", "A strong economy attracts investment.") });
  const pool = [
    target,
    word("big", { syn: ["large", "huge"] }),
    word("quick", { syn: ["fast", "rapid"] }),
    word("tidy", { syn: ["neat"], ant: ["messy"] }),
    word("tough", { syn: ["strong"] }), // lists the target word: never a distractor source
    word("mighty", { syn: ["powerful"] }), // not excluded as an entry, but "powerful" is the target's synonym
  ];
  for (let seed = 1; seed < 40; seed++) {
    const q = paraphraseQuestion(target, pool, seed);
    assert.ok(q);
    assert.deepEqual(q.sentence, ["A ", "strong", " economy attracts investment."]);
    assert.equal(q.kind, "syn");
    assert.deepEqual(q.all, ["powerful", "sturdy"]);
    assert.ok(q.all.includes(q.answer));
    assert.equal(q.options.length, 4);
    assert.ok(q.options.includes(q.answer));
    const lowered = q.options.map((o) => o.toLowerCase());
    assert.equal(new Set(lowered).size, 4);
    const distractors = q.options.filter((o) => o !== q.answer);
    for (const d of distractors) {
      assert.ok(!["strong", "powerful", "sturdy", "weak", "tough"].includes(d.toLowerCase()), d);
    }
  }
});

test("paraphrase question falls back to ex[0], then to antonyms, and prefers same-POS distractors", () => {
  const target = word("calm", { ant: ["agitated"], ex: ex("The sea was calm today.") });
  const pool = [
    target,
    word("a1", { syn: ["x1"] }, "adj."),
    word("a2", { syn: ["x2"] }, "adj."),
    word("a3", { syn: ["x3"] }, "adj."),
    word("n1", { syn: ["y1", "y2", "y3"] }, "n."),
  ];
  const q = paraphraseQuestion(target, pool, 5);
  assert.ok(q);
  assert.deepEqual(q.sentence, ["The sea was ", "calm", " today."]);
  assert.equal(q.kind, "ant");
  assert.equal(q.answer, "agitated");
  // Three same-POS words are available, so no other-POS word appears.
  assert.ok(q.options.every((o) => o === "agitated" || /^(a\d|x\d)$/.test(o)));
});

test("paraphrase question returns null without highlight, related words, or three distractors", () => {
  const sentence = ex("A strong economy attracts investment.");
  const pool = [word("big", { syn: ["large"] }), word("quick", { syn: ["fast"] })];
  assert.equal(paraphraseQuestion(word("strong", { syn: ["powerful"], ex: ex("Nothing here.") }), pool, 1), null);
  assert.equal(paraphraseQuestion(word("strong", { ex: sentence }), pool, 1), null);
  assert.equal(paraphraseQuestion(word("strong", { syn: ["powerful"], ex: [] }), pool, 1), null);
  // Candidates are big, large, quick, fast; the target's own synonyms remove two, leaving two.
  assert.equal(paraphraseQuestion(word("strong", { syn: ["powerful", "big", "quick"], ex: sentence }), pool, 1), null);
});

test("paraphrase question ignores duplicates case-insensitively", () => {
  const target = word("strong", { syn: ["powerful"], ex: ex("A strong economy attracts investment.") });
  // Candidates are "a" plus three spellings of one word: two distinct words, not three.
  const pool = [target, word("a", { syn: ["Large", "large", "LARGE"] })];
  assert.equal(paraphraseQuestion(target, pool, 1), null);
  const more = [...pool, word("b")];
  assert.equal(new Set(paraphraseQuestion(target, more, 1)?.options.map((o) => o.toLowerCase())).size, 4);
});

test("family question parses fam items and asks for another part of speech", () => {
  assert.deepEqual(parseFamily(word("x", { fam: ["strength (n.)", "strongly (adv.)", "odd (prep.)", "bad"] })), [
    { word: "strength", pos: "n" },
    { word: "strongly", pos: "adv" },
  ]);
  const target = word("strong", { fam: ["strength (n.)", "strengthen (v.)", "strongly (adv.)"] });
  const pool = [target, word("wise", { fam: ["wisdom (n.)", "wisely (adv.)"] }), word("act", { fam: ["action (n.)", "active (adj.)"] }, "v.")];
  for (let seed = 1; seed < 40; seed++) {
    const q = familyQuestion(target, pool, seed);
    assert.ok(q);
    assert.notEqual(q.pos, "adj");
    assert.equal(q.options.length, 4);
    assert.ok(q.options.includes(q.answer));
    assert.equal(new Set(q.options.map((o) => o.toLowerCase())).size, 4);
    assert.equal(q.family.length, 3);
    // Every distractor has a part of speech other than the asked one, so only one option can be right.
    const asked = new Map([...q.family, { word: "strong", pos: "adj" as const }, { word: "wisdom", pos: "n" as const }, { word: "wisely", pos: "adv" as const }, { word: "action", pos: "n" as const }, { word: "active", pos: "adj" as const }].map((m) => [m.word, m.pos]));
    for (const o of q.options.filter((x) => x !== q.answer)) assert.notEqual(asked.get(o), q.pos, o);
  }
});

test("family question uses the target's own family before other words", () => {
  const target = word("advise", { fam: ["advice (n.)", "advisor (n.)", "advisory (adj.)", "advisable (adj.)"] }, "v.");
  const pool = [target, word("wise", { fam: ["wisdom (n.)"] })];
  const q = familyQuestion(target, pool, 3);
  assert.ok(q);
  // Own-family candidates other than the asked POS are enough for all three distractors.
  assert.ok(!q.options.includes("wisdom"));
  assert.ok(q.options.every((o) => o === q.answer || ["advise", "advice", "advisor", "advisory", "advisable"].includes(o)));
});

test("family question needs another POS and three distractors", () => {
  const pool = [word("wise", { fam: ["wisdom (n.)"] }), word("act", { fam: ["action (n.)"] }, "v.")];
  assert.equal(familyQuestion(word("strong", { fam: [] }), pool, 1), null);
  // The only family member has the target's own POS.
  assert.equal(familyQuestion(word("strong", { fam: ["strong (adj.)"] }), pool, 1), null);
  // Fewer than three distractors in total.
  assert.equal(familyQuestion(word("strong", { fam: ["strength (n.)"] }), pool, 1), null);
});

test("sentence check accepts every regular form of the word", () => {
  for (const [w, s] of [["make", "My mother is making a cake"], ["use", "She was using my old phone"], ["die", "The plants are dying without water"], ["shelf", "Put the books on those shelves"], ["goose", "We saw wild geese there"], ["cheque/check", "He paid me with a cheque"], ["cheque/check", "He paid me with a check"]])
    assert.deepEqual(sentenceCheck(s, word(w, {})), { ok: true, reason: "ok" }, s);
  assert.equal(sentenceCheck("My mother is baking a cake", word("make", {})).reason, "missing");
});

test("sentence check rejects short, missing and copied sentences", () => {
  const target = word("strong", { ex: ex("He is strong.", "A strong economy attracts investment.") });
  assert.deepEqual(sentenceCheck("  A strong team  ", target), { ok: false, reason: "short" });
  assert.deepEqual(sentenceCheck("The team played very well today.", target), { ok: false, reason: "missing" });
  assert.deepEqual(sentenceCheck("a strong economy attracts   INVESTMENT.", target), { ok: false, reason: "copied" });
  assert.deepEqual(sentenceCheck("The team grew stronger after the long winter break.", target), { ok: true, reason: "ok" });
});

// Every exported *Question builder is covered, including ones added later.
test("no choice question offers two spellings of one word", () => {
  const all: Entry[] = readdirSync("public/atlas/entries").flatMap((f) => JSON.parse(readFileSync(`public/atlas/entries/${f}`, "utf8")));
  const byWord = new Map(all.map((e) => [e.w.toLowerCase(), e]));
  const builders = Object.entries(drills).filter(([name]) => name.endsWith("Question")) as [string, (target: Entry, pool: Entry[], seed: number) => { options: string[] } | null][];
  assert.ok(builders.length >= 3);
  all.forEach((target, i) => {
    const twin = byWord.get(twinOf(target.w) ?? "");
    const pool = [target, ...(twin ? [twin] : []), ...all.slice(i + 1, i + 9)];
    for (const [name, build] of builders)
      for (const seed of twin ? [1, 2, 3, 4, 5, 6, 7, 8] : [i]) {
        const options = build(target, pool, seed)?.options ?? [];
        options.forEach((a, k) => options.slice(k + 1).forEach((b) => assert.ok(!accepts(a, b), `${name} ${target.id}: ${a} / ${b}`)));
      }
  });
});

const long = (w: string, sentence: string) => listeningGaps(word(w, { ex: ex("Short one.", sentence) }), 1);

test("listening blanks include the headword once, stay apart and hide every form of the word", () => {
  const sentence = "Older residents often prefer quiet streets because heavy traffic disturbs their sleep.";
  const g = long("prefer", sentence);
  assert.ok(g?.answers.includes("prefer"));
  assert.deepEqual(long("prefer", sentence), g);
  // Repeated, inflected or spelled the other way in view: never a blank.
  for (const [w, text] of [
    ["study", "Students who study abroad say that studying there improves their language skills quickly."],
    ["teach", "Schools taught music for years before anyone began teaching their staff modern methods."],
    ["colour", "Bright colour attracts young buyers while pale colors usually calm nervous visitors."],
    ["use", "Farmers using less water can still use modern machines during long summers."],
  ]) {
    const seen = long(w, text)!;
    assert.ok(!seen.answers.some((a) => headwordPattern(w).test(a) || headwordPattern(canon(w)).test(a)), `${w}: ${seen.answers}`);
  }
  // Only two usable words, side by side; then no second sentence at all.
  assert.equal(long("absent", "It was the public transport."), null);
  assert.equal(listeningGaps(word("absent", { ex: ex("Only one short sentence here.") }), 1), null);
});

test("every real entry gives two or three listening blanks that the visible text does not reveal", () => {
  const all: Entry[] = readdirSync("public/atlas/entries").flatMap((f) => JSON.parse(readFileSync(`public/atlas/entries/${f}`, "utf8")));
  let headwords = 0;
  for (const e of all) {
    const g = listeningGaps(e, hashSeed(e.id));
    assert.ok(g && (g.answers.length === 2 || g.answers.length === 3), e.id);
    assert.equal(g.text.map((part, i) => part + (g.answers[i] ?? "")).join(""), e.ex[1].en);
    for (const between of g.text.slice(1, -1)) assert.match(between, /\p{L}/u, `${e.id}: adjacent blanks`);
    const visible = (g.text.join(" ").match(/\p{L}+/gu) ?? []).map(canon);
    // "with" and "must" look like bases of "wither" and "muster".
    const forms = new Set(visible.filter((v) => v.length > 3 && !/^(?:with|must|their)$/.test(v)).flatMap(baseForms));
    for (const a of g.answers) {
      assert.ok(!visible.includes(canon(a)), `${e.id}: ${a} is visible`);
      assert.ok(!baseForms(canon(a)).some((b) => forms.has(b)), `${e.id}: a form of ${a} is visible`);
    }
    if (g.answers.some((a) => headwordPattern(e.w.split("/")[0]).test(a))) headwords++;
  }
  // The rest repeat the headword, or show another form of it.
  assert.ok(headwords > all.length * 0.99, String(headwords));
});

test("a listening blank ignores case, outer punctuation, typography and UK/US spelling", () => {
  for (const [input, answer] of [["  Reduce. ", "reduce"], ["“color”", "colour"], ["organise", "organize"], ["o’clock", "o'clock"], ["P.M", "p.m."], ["check‑out", "check-out"]]) assert.ok(gapCorrect(input, answer), input);
  for (const [input, answer] of [["", "reduce"], ["...", "reduce"], ["reduces", "reduce"], ["check", "cheque"]]) assert.ok(!gapCorrect(input, answer), input);
});

test("no family question in the whole atlas has two right answers", () => {
  const dir = "public/atlas/entries/";
  const all = readdirSync(dir).flatMap((f) => JSON.parse(readFileSync(dir + f, "utf8")) as Entry[]);
  let asked = 0;
  all.forEach((e, i) => {
    const q = familyQuestion(e, all.slice(Math.max(0, i - 5), i + 5), hashSeed(e.id));
    if (!q) return;
    asked++;
    const right = [...q.family, ...e.senses.map((s) => ({ word: e.w, pos: s.pos.replace(".", "") }))].filter((m) => m.pos === q.pos).map((m) => m.word.toLowerCase());
    assert.deepEqual(q.options.filter((o) => right.includes(o.toLowerCase())), [q.answer], e.id);
  });
  assert.ok(asked > 4900, String(asked));
});
