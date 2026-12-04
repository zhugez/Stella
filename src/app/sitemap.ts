import { SITE, wordIds } from "../atlas/server";

const PAGES = ["", "/atlas", "/practice", "/reading", "/learn", "/about"];

export default function sitemap() {
  return [
    ...PAGES.map((p) => ({ url: SITE + p, changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.7 })),
    ...wordIds().map((id) => ({ url: `${SITE}/atlas/${encodeURIComponent(id)}`, changeFrequency: "monthly" as const, priority: 0.4 })),
  ];
}
