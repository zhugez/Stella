#!/usr/bin/env node
/** Validate the public Word Atlas dataset: structure, references and media files. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pub = path.join(root, "public/atlas");
const index = JSON.parse(fs.readFileSync(path.join(pub, "index.json"), "utf8"));
const errors = [];
const warn = { headwordNotInExample: 0, missingIpa: 0, oneExample: 0, missingViWord: 0, tipViLostTerms: 0 };
const fail = (msg) => errors.length < 50 && errors.push(msg);
/** Width and height of a lossy, lossless or extended WebP. */
const webpSize = (file) => {
  const b = Buffer.alloc(30);
  const fd = fs.openSync(file, "r");
  fs.readSync(fd, b, 0, 30, 0);
  fs.closeSync(fd);
  const kind = b.toString("latin1", 12, 16);
  if (kind === "VP8 ") return `${b.readUInt16LE(26) & 0x3fff}x${b.readUInt16LE(28) & 0x3fff}`;
  if (kind === "VP8L") return `${(b.readUInt32LE(21) & 0x3fff) + 1}x${((b.readUInt32LE(21) >> 14) & 0x3fff) + 1}`;
  return `${b.readUIntLE(24, 3) + 1}x${b.readUIntLE(27, 3) + 1}`;
};

if (index.words.length !== index.count) fail(`count ${index.count} != rows ${index.words.length}`);
const ids = new Set();
index.words.forEach((r, i) => {
  const [id, word, zh, , cefr, topic, media] = r;
  if (!/^[a-z0-9-]{1,64}$/.test(id) || ids.has(id)) fail(`bad or duplicate id at ${i}: ${id}`);
  ids.add(id);
  if (!word || !zh) fail(`empty word or meaning: ${id}`);
  if (!(cefr >= 0 && cefr < index.cefr.length)) fail(`bad level: ${id}`);
  if (!(topic >= 0 && topic < index.topics.length)) fail(`bad topic: ${id}`);
  const need = [
    [1, `img/${id}.webp`],
    [1, `thumb/${id}.webp`],
    [2, `audio/uk/${id}.mp3`],
    [4, `audio/us/${id}.mp3`],
    [8, `audio/ex/${id}.mp3`],
    [16, `audio/ex2/${id}.mp3`],
  ];
  for (const [bit, file] of need) if (!!(media & bit) !== fs.existsSync(path.join(pub, file))) fail(media & bit ? `missing ${file}` : `unused ${file}: delete it or set its media flag`);
  for (const [dir, size] of [["img", "512x512"], ["thumb", "200x200"]]) {
    const file = path.join(pub, dir, `${id}.webp`);
    if (media & 1 && fs.existsSync(file) && webpSize(file) !== size) fail(`${dir}/${id}.webp is ${webpSize(file)}, expected ${size}`);
  }
});

// data/ is the published download: same words, same order, same source text as the app's entries.
const download = JSON.parse(fs.readFileSync(path.join(root, "data/word-atlas.json"), "utf8"));
if (download.length !== index.count) fail(`data/word-atlas.json has ${download.length} words, expected ${index.count}`);
const english = (col) => col.map((c) => c.split("｜")[0]);
const shared = (e) => [
  e.id, e.w, e.uk, e.us, e.cefr, e.topic, e.tip, e.note, e.fam, e.syn, e.ant, english(e.col),
  e.senses.map((s) => [s.pos, s.zh, s.en]), e.ex.map((x) => [x.en, x.zh]),
];
const SHARED = ["id", "w", "uk", "us", "cefr", "topic", "tip", "note", "fam", "syn", "ant", "col", "senses", "ex"];
const cell = (s) => (/[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
const csv = [
  "id,word,ipa_uk,ipa_us,cefr,topic,meanings_zh,definition_en,example1_en,example1_zh,example2_en,example2_zh,collocations,word_family,synonyms,antonyms,tip_zh",
  ...download.map((e) =>
    [
      e.id, e.w, e.uk, e.us, e.cefr, e.topic, e.senses.map((s) => `${s.pos} ${s.zh}`).join(" | "), e.senses.map((s) => s.en).join(" | "),
      e.ex[0]?.en ?? "", e.ex[0]?.zh ?? "", e.ex[1]?.en ?? "", e.ex[1]?.zh ?? "", e.col.join(" ; "), e.fam.join(" ; "), e.syn.join(", "), e.ant.join(", "), e.tip,
    ].map(cell).join(","),
  ),
];
const csvRows = fs.readFileSync(path.join(root, "data/word-atlas.csv"), "utf8").replace(/\r\n$/, "").split("\r\n");
csv.forEach((row, i) => row !== csvRows[i] && fail(`data/word-atlas.csv row ${i + 1} differs from data/word-atlas.json: ${row.split(",")[0]}`));

const plain = (s) => (s || "").toLowerCase().replace(/[\s.]+/g, " ").trim();
/** Vietnamese example -> English example, to find a translation that sits under the wrong sentence. */
const translated = new Map();
/** Share of words two sentences have in common. Synonym entries may have near-identical examples. */
const overlap = (a, b) => {
  const [x, y] = [new Set(a.split(" ")), new Set(b.split(" "))];
  return x.intersection(y).size / x.union(y).size;
};

let entries = 0;
let examples = 0;
for (let n = 0; n * index.chunk < index.count; n++) {
  const chunk = JSON.parse(fs.readFileSync(path.join(pub, `entries/${n}.json`), "utf8"));
  chunk.forEach((e, k) => {
    const row = index.words[n * index.chunk + k];
    if (!row || row[0] !== e.id) return fail(`chunk ${n} out of order at ${e.id}`);
    entries++;
    const gloss = `${e.senses[0]?.pos} ${e.vi_word}`;
    if (row[1] !== e.w || row[2] !== gloss || index.cefr[row[4]] !== e.cefr || index.topics[row[5]][0] !== e.topic || row[6] !== e.m) fail(`index.json row differs from entry: ${e.id}`);
    const other = download[n * index.chunk + k];
    if (other) {
      const [a, b] = [shared(e), shared(other)];
      SHARED.forEach((name, i) => JSON.stringify(a[i]) !== JSON.stringify(b[i]) && fail(`data/word-atlas.json differs from entries: ${e.id}.${name}`));
    }
    if ([...e.syn, ...e.ant].some((s) => /[^\p{Script=Latin}\d '’.,/-]/u.test(s))) fail(`syn/ant must be English: ${e.id}`);
    if (!Array.isArray(e.senses) || !e.senses.length || e.senses.some((s) => !s.zh)) fail(`no senses: ${e.id}`);
    if (!Array.isArray(e.ex) || !e.ex.length || e.ex.some((x) => !x.en || !x.zh)) fail(`bad examples: ${e.id}`);
    examples += e.ex.length;
    if (e.ex.length < 2) warn.oneExample++;
    if (!e.uk && !e.us) warn.missingIpa++;
    if (typeof e.vi_word !== "string" || !e.vi_word) warn.missingViWord++;
    // tip_vi must keep the Latin-script terms of tip (headwords, example words).
    // IPA such as 读/z/ is skipped; word lists such as last/next/this are kept.
    const terms = [...new Set((e.tip || "").replace(/(^|[^A-Za-z])\/[^/\s]+\//g, "$1 ").match(/[A-Za-z][A-Za-z'-]*[A-Za-z]|[A-Za-z]{2,}/g) || [])];
    const tipVi = (e.tip_vi || "").toLowerCase();
    if (terms.some((t) => !tipVi.includes(t.toLowerCase()))) warn.tipViLostTerms++;
    // tip_fr explains English words, so each of them must still be there as a whole word.
    const latin = "A-Za-zÀ-ÖØ-öø-ÿ";
    const tipWords = (e.tip || "").replace(new RegExp(`(^|[^${latin}])/[^/\\s]+/`, "g"), "$1 ").match(new RegExp(`[${latin}][${latin}'-]*[${latin}]`, "g")) || [];
    const lostFr = tipWords.filter((t) => !new RegExp(`(?<![${latin}])${t}(?![${latin}])`, "i").test(e.tip_fr || ""));
    if (lostFr.length) fail(`tip_fr lost English words: ${e.id}: ${lostFr.join(", ")}`);
    for (const [en, vi] of [...e.senses.map((s) => [s.en, s.vi]), ...e.ex.map((x) => [x.en, x.vi]), ...e.col.map((c) => c.split("｜"))])
      if (!vi || (/\s/.test(en.trim()) && plain(en) === plain(vi))) fail(`not translated into Vietnamese: ${e.id}: ${en}`);
    for (const x of e.ex) {
      const other = translated.get(plain(x.vi));
      if (other && overlap(other, plain(x.en)) < 0.5) fail(`two English examples share one Vietnamese translation: ${e.id}: ${x.vi}`);
      translated.set(plain(x.vi), plain(x.en));
    }
    if (/[\u200b-\u200f\u2060\ufeff\u00ad]/.test(JSON.stringify(e))) fail(`invisible character: ${e.id}`);
    const stem = e.w.toLowerCase().split(" ")[0].replace(/(e|y)$/, "").slice(0, 5);
    if (e.ex[0] && !e.ex[0].en.toLowerCase().includes(stem)) warn.headwordNotInExample++;
    for (const k of ["col", "fam", "syn", "ant"]) if (!Array.isArray(e[k])) fail(`${k} not array: ${e.id}`);
  });
}
if (entries !== index.count) fail(`entries ${entries} != count ${index.count}`);
if (examples !== index.examples) fail(`examples ${examples} != ${index.examples}`);

const bits = (b) => index.words.filter((r) => r[6] & b).length;
console.log(
  JSON.stringify(
    { words: index.count, examples, illustrated: bits(1), ukAudio: bits(2), usAudio: bits(4), sentenceAudio: bits(8), ieltsSentenceAudio: bits(16), warnings: warn, errors: errors.length },
    null,
    1,
  ),
);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
