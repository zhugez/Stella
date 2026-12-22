import index from "../../public/atlas/index.json";
import { bareWord } from "../lib/text";
import { MEDIA, type Entry } from "./types";

/** Server-only view of the atlas: atlas/index.json is bundled, entry chunks are read from the ASSETS binding. */
export const SITE = "https://stella.lyngocvu.tech";
const rows = index.words as unknown as [string, string, string, string, number, number, number][];
const byId = new Map(rows.map((r) => [r[0], r]));
const idByWord = new Map(rows.map((r) => [r[1].toLowerCase(), r[0]]));

export const wordIds = () => rows.map((r) => r[0]);

/** True for a word page that does not exist. Notes ("u:word") live only in the learner's browser, so they never count as missing. */
export function isMissingWord(pathname: string) {
  const id = /^\/atlas\/([^/]+)\/?$/.exec(pathname)?.[1];
  return !!id && !byId.has(id) && !/^u(?::|%3a)/i.test(id);
}

export function wordMeta(id: string) {
  const r = byId.get(id);
  return r ? { id: r[0], word: r[1], gloss: r[2], ipa: r[3], cefr: index.cefr[r[4]], hasImage: !!(r[6] & MEDIA.img) } : undefined;
}

type Assets = { fetch(url: string): Promise<Response> };
let assets: Assets | undefined;
/** The Worker entry hands over its ASSETS binding before any page renders. */
export const bindAssets = (binding: Assets) => {
  assets = binding;
};

// Parsed chunks kept per isolate, least recently used first. Only finished results are shared:
// a Worker request may not await a promise that another request started.
const MAX_CHUNKS = 8;
const chunks = new Map<number, Entry[]>();

async function loadChunk(n: number): Promise<Entry[]> {
  let list = chunks.get(n);
  if (!list) {
    const res = await assets?.fetch(`${SITE}/atlas/entries/${n}.json`);
    if (!res?.ok) throw new Error(`entries/${n}.json: ${res?.status ?? "no ASSETS binding"}`);
    list = (await res.json()) as Entry[];
  }
  chunks.delete(n);
  chunks.set(n, list);
  if (chunks.size > MAX_CHUNKS) chunks.delete(chunks.keys().next().value!);
  return list;
}

export interface RelatedWord {
  label: string;
  /** Set when the word has its own page. */
  id?: string;
}

export const relatedWords = (labels: string[], self: string): RelatedWord[] =>
  labels.map((label) => {
    const id = idByWord.get(bareWord(label));
    return id && id !== self ? { label, id } : { label };
  });

/** Everything the server-rendered word page shows. Without its chunk a word keeps what index.json knows. */
export async function wordPage(id: string) {
  const row = byId.get(id);
  if (!row) return undefined;
  const [, word, gloss, ipa, cefr, topic, media] = row;
  const order = rows.indexOf(row);
  const e = await loadChunk(Math.floor(order / index.chunk)).then(
    (list) => list.find((x) => x.id === id),
    (error: Error) => void console.error(error.message),
  );
  const neighbor = (d: number): RelatedWord | undefined => rows[order + d] && { id: rows[order + d][0], label: rows[order + d][1] };
  return {
    id,
    word,
    uk: e?.uk || ipa,
    us: e?.us || "",
    cefr: index.cefr[cefr],
    topic: index.topics[topic][0],
    img: media & MEDIA.img ? `/atlas/img/${id}.webp` : null,
    gloss: e?.vi_word ?? "",
    senses: e?.senses.map(({ pos, vi, en }) => ({ pos, vi: vi ?? "", en })) ?? [{ pos: "", vi: gloss, en: "" }],
    ex: e?.ex.map(({ en, vi }) => ({ en, vi: vi ?? "" })) ?? [],
    col: e?.col ?? [],
    fam: relatedWords(e?.fam ?? [], id),
    syn: relatedWords(e?.syn ?? [], id),
    ant: relatedWords(e?.ant ?? [], id),
    tip: e?.tip_vi ?? "",
    note: e?.note ?? "",
    prev: neighbor(-1),
    next: neighbor(1),
  };
}

export type WordPageData = NonNullable<Awaited<ReturnType<typeof wordPage>>>;

/** schema.org DefinedTerm, ready for a script element: "<" is escaped so no entry text can close it. */
export function wordJsonLd(w: Pick<WordPageData, "id" | "word" | "senses" | "img">) {
  const set = { "@type": "DefinedTermSet", name: "Stella", url: `${SITE}/atlas` };
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "DefinedTerm",
    name: w.word,
    inLanguage: "en",
    description: w.senses.map((s) => [s.vi, s.en].filter(Boolean).join(": ")).join("; "),
    url: `${SITE}/atlas/${encodeURIComponent(w.id)}`,
    image: w.img ? SITE + w.img : undefined,
    inDefinedTermSet: set,
  }).replace(/</g, "\\u003c");
}

/** The first word of each chunk. With the previous and next links these reach every word without listing all of them. */
export const atlasSample = () => ({
  count: index.count,
  examples: index.examples,
  topics: index.topics.length,
  words: rows.filter((_, i) => i % index.chunk === 0).map((r) => ({ id: r[0], label: r[1] })),
});
