import type { Atlas } from "../atlas/types";
import { hashSeed } from "../lib/text";

/** Nineteen star colours, one per IELTS topic, tuned to glow on deep navy. */
export const TOPIC_COLORS = [
  "#f2c46d", "#ef8f6b", "#8fd0c8", "#9fb8ff", "#9be38f", "#ff9fa8", "#f7d9a8", "#c6a7ff", "#ffd36b", "#7fc4ff",
  "#ffb38a", "#86e0b5", "#d8c3a5", "#b5e48c", "#ffe6b0", "#ff8fc3", "#a8d8ff", "#ffcf7a", "#e0b0ff",
];

const TOPIC_RGB = TOPIC_COLORS.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));

/** Deterministic pseudo-random numbers per word, so the galaxy looks the same everywhere. */
function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GalaxyLayout {
  n: number;
  positions: Float32Array;
  colors: Float32Array;
  seeds: Float32Array;
  /** Topic of every star. */
  topics: Float32Array;
  ids: string[];
  index: Map<string, number>;
  /** Centre of each topic cluster, for floating labels. */
  topicCenters: [number, number, number][];
}

/** How tightly the arms wind, in radians per unit of radius. */
export const WIND = 3.4;
/** Gathers an even ring of angles into four arms, keeping their order. */
const gather = (a: number) => a + 0.17 * Math.sin(4 * a);

/**
 * A spiral galaxy: each IELTS topic owns a slice as wide as its word count, and the
 * slices gather into four arms. Easy words sit near the core and the hardest at the
 * rim, so learning visibly travels outward.
 */
function layoutGalaxy(atlas: Atlas): GalaxyLayout {
  const words = atlas.words;
  const n = words.length;
  const positions = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const seeds = new Float32Array(n);
  const arms = atlas.topics.length;
  const counts = Array.from({ length: arms }, () => 0);
  words.forEach((w) => counts[w.topic]++);
  const topics = Float32Array.from(words, (w) => w.topic);
  let before = 0;
  const slices = counts.map((c) => {
    const width = (c / n) * Math.PI * 2;
    before += width;
    return { mid: before - width / 2, width };
  });
  words.forEach((w, i) => {
    const r = rand(hashSeed(w.id));
    const gauss = () => (r() + r() + r() - 1.5) / 1.5;
    const radius = 0.1 + (w.cefr / 5) * 0.72 + r() * 0.16;
    const { mid, width } = slices[w.topic];
    const angle = gather(mid + gauss() * width * 0.62) + radius * WIND + gauss() * 0.03;
    const thick = 0.05 * (1 - radius * 0.6);
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = gauss() * thick;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
    colors.set(TOPIC_RGB[w.topic % TOPIC_RGB.length], i * 3);
    seeds[i] = r();
  });
  // Label each arm where it is widest, half-way out.
  const mid = 0.74;
  return {
    n,
    positions,
    colors,
    seeds,
    topics,
    ids: words.map((w) => w.id),
    index: new Map(words.map((w, i) => [w.id, i])),
    topicCenters: atlas.topics.map((_, t) => {
      const a = gather(slices[t].mid) + mid * WIND;
      return [Math.cos(a) * mid, 0, Math.sin(a) * mid] as [number, number, number];
    }),
  };
}

// Keyed by the word list: adding a note makes a new atlas object but the same words.
const layouts = new WeakMap<object, GalaxyLayout>();
export function layoutOf(atlas: Atlas) {
  let l = layouts.get(atlas.words);
  if (!l) layouts.set(atlas.words, (l = layoutGalaxy(atlas)));
  return l;
}
