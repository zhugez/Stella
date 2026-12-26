import { tr } from "../i18n";
import type { Atlas, Entry, IndexRow, WordRef } from "./types";
import { MEDIA } from "./types";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const url = (p: string) => `${BASE}/atlas/${p}`;

interface IndexFile {
  id: string;
  name: string;
  count: number;
  examples: number;
  illustrated: number;
  chunk: number;
  topics: [string, string][];
  cefr: string[];
  words: IndexRow[];
}

const TOPIC_NAMES_EN: Record<string, string> = {
  education: "Education",
  work: "Work & Career",
  technology: "Technology",
  science: "Science",
  environment: "Environment",
  health: "Health",
  society: "Society",
  government: "Law & Politics",
  economy: "Economy",
  media: "Media",
  arts: "Arts",
  travel: "Travel",
  city: "City Life",
  nature: "Nature",
  daily: "Daily Life",
  emotion: "Emotions",
  thinking: "Mind & Logic",
  sport: "Sports",
  history: "History",
};

export async function loadOpenAtlas(): Promise<Atlas> {
  const res = await fetch(url("index.json?v=stella-v2"));
  if (!res.ok) throw new Error(tr("err_index_load").replace("{status}", String(res.status)));
  const idx = (await res.json()) as IndexFile;
  const words: WordRef[] = idx.words.map((r, order) => ({
    id: r[0],
    word: r[1],
    zh: r[2],
    ipa: r[3],
    cefr: r[4],
    topic: r[5],
    media: r[6],
    zh_word: r[7] || "",
    fr_word: r[8] || "",
    order,
  }));
  const byId = new Map(words.map((w) => [w.id, w]));
  const cache = new Map<string, Entry>();
  const pending = new Map<number, Promise<void>>();

  const loadChunk = (n: number) => {
    let p = pending.get(n);
    if (!p) {
      p = fetch(url(`entries/${n}.json?v=stella-v2`))
        .then((r) => {
          if (!r.ok) throw new Error(tr("err_entries_load").replace("{status}", String(r.status)));
          return r.json() as Promise<Entry[]>;
        })
        .then((list) => list.forEach((e) => cache.set(e.id, e)))
        .catch((e) => {
          pending.delete(n);
          throw e;
        });
      pending.set(n, p);
    }
    return p;
  };

  return {
    id: idx.id,
    name: idx.name,
    kind: "open",
    count: idx.count,
    examples: idx.examples,
    illustrated: idx.illustrated,
    topics: idx.topics.map(([slug, name]) => [slug, TOPIC_NAMES_EN[slug] || name]),
    cefr: idx.cefr,
    words,
    byId,
    peek: (id) => cache.get(id),
    async entry(id) {
      const hit = cache.get(id);
      if (hit) return hit;
      const ref = byId.get(id);
      if (!ref) throw new Error(tr("err_word_not_found").replace("{id}", id));
      await loadChunk(Math.floor(ref.order / idx.chunk));
      const e = cache.get(id);
      if (!e) throw new Error(tr("err_word_not_found").replace("{id}", id));
      return e;
    },
    img: (ref, size = "full") =>
      ("media" in ref && typeof ref.media === "number" ? ref.media : (ref as Entry).m) & MEDIA.img
        ? url(`${size === "thumb" ? "thumb" : "img"}/${ref.id}.webp${size === "thumb" ? "?v=200" : ""}`)
        : null,
    audio(ref, kind) {
      const m = "media" in ref && typeof ref.media === "number" ? ref.media : (ref as Entry).m;
      const bit = MEDIA[kind];
      return m & bit ? url(`audio/${kind}/${ref.id}.mp3`) : null;
    },
  };
}

/** Rows from the legacy private catalog served only by the local dev server. */
interface PrivateWord {
  id: string;
  seq: number;
  word: string;
  meaning: string;
  phonetic: string;
  sentence: string;
  translation: string;
  hint: string;
  image?: string | null;
  uk?: string | null;
  us?: string | null;
  sentenceAudio?: string | null;
}

/** A private word in the shape of the open atlas; its level and topic are those of the same word there. */
function privateWord(w: PrivateWord, order: number, twin: WordRef | undefined, open: Atlas | null) {
  const pos = (w.meaning.match(/·\s*([a-z]+\.)\s*$/) || [])[1] || "";
  const zh = w.meaning.replace(/\s*·\s*[a-z]+\.\s*$/, "");
  const media = (w.image ? MEDIA.img : 0) | (w.uk ? MEDIA.uk : 0) | (w.us ? MEDIA.us : 0) | (w.sentenceAudio ? MEDIA.ex : 0);
  const entry: Entry = {
    id: w.id,
    w: w.word,
    uk: w.phonetic,
    us: "",
    senses: [{ pos, zh, en: "" }],
    ex: w.sentence ? [{ en: w.sentence, zh: w.translation }] : [],
    col: [],
    fam: [],
    syn: [],
    ant: [],
    tip: w.hint,
    m: media,
    cefr: open?.cefr[twin?.cefr ?? -1] ?? "B1",
    topic: open?.topics[twin?.topic ?? -1]?.[0] ?? "thinking",
    media: { img: w.image, uk: w.uk, us: w.us, ex: w.sentenceAudio },
  };
  return { entry, ref: { id: w.id, word: w.word, zh: `${pos} ${zh}`.trim(), ipa: w.phonetic, cefr: twin?.cefr ?? 2, topic: twin?.topic ?? 16, media, order } satisfies WordRef };
}

export async function loadPrivateAtlas(open: Atlas | null): Promise<Atlas | null> {
  const res = await fetch("/local/catalog.json", { cache: "no-store" }).catch(() => null);
  if (!res?.ok || !res.headers.get("content-type")?.includes("json")) return null;
  const cat = (await res.json()) as { id: string; name: string; words: PrivateWord[] };
  const entries = new Map<string, Entry>();
  const twins = new Map(open?.words.map((o) => [o.word.toLowerCase(), o]) ?? []);
  const words: WordRef[] = cat.words.map((w, order) => {
    const { entry, ref } = privateWord(w, order, twins.get(w.word.toLowerCase()), open);
    entries.set(w.id, entry);
    return ref;
  });
  const byId = new Map(words.map((w) => [w.id, w]));
  const pick = (ref: WordRef | Entry) => entries.get(ref.id)?.media;
  return {
    id: cat.id,
    name: cat.name,
    kind: "private",
    count: words.length,
    examples: [...entries.values()].reduce((n, e) => n + e.ex.length, 0),
    illustrated: words.filter((w) => w.media & MEDIA.img).length,
    topics: open?.topics ?? [["thinking", tr("topic_general")]],
    cefr: open?.cefr ?? ["A1", "A2", "B1", "B2", "C1", "C2"],
    words,
    byId,
    peek: (id) => entries.get(id),
    entry: async (id) => {
      const e = entries.get(id);
      if (!e) throw new Error(tr("err_word_not_found").replace("{id}", id));
      return e;
    },
    img: (ref) => pick(ref)?.img ?? null,
    audio: (ref, kind) => pick(ref)?.[kind] ?? null,
  };
}
