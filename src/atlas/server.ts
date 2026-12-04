import index from "../../public/atlas/index.json";

/** Server-only view of atlas/index.json (id, word, vi, ipa, cefr, topic, media, zh, fr) for metadata and the sitemap. */
export const SITE = "https://stella.lyngocvu.tech";
const rows = index.words as unknown as [string, string, string, string, number, number, number][];
const byId = new Map(rows.map((r) => [r[0], r]));

export const wordIds = () => rows.map((r) => r[0]);

export function wordMeta(id: string) {
  const r = byId.get(id);
  return r ? { id: r[0], word: r[1], gloss: r[2], ipa: r[3], cefr: index.cefr[r[4]], hasImage: !!(r[6] & 1) } : undefined;
}
