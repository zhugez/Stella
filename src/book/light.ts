export type RGB = [number, number, number];
export interface Light {
  /** Azimuth and elevation of the key light, degrees. 0 is straight behind the reader. */
  az: number;
  el: number;
  sun: RGB;
  sky: RGB;
  bounce: RGB;
  shade: RGB;
  page: RGB;
  air: RGB;
  horizon: RGB;
  night: number;
}

const hex = (s: string): RGB => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as RGB;
const lin = (s: string, k = 1): RGB => hex(s).map((v) => v ** 2.2 * k) as RGB;
const key = (hour: number, az: number, el: number, sun: RGB, sky: RGB, bounce: RGB, shade: string, page: string, air: string, horizon: string, night: number): [number, Light] => [
  hour,
  { az, el, sun, sky, bounce, shade: hex(shade), page: hex(page), air: hex(air), horizon: hex(horizon), night },
];

/** The day as a reader sees it: one row per moment, blended in between. */
const NIGHT = [lin("#b4c4ea", 0.58), lin("#5f74a8", 0.66), lin("#43507a", 0.6), "#04081a", "#0b1426", "#16294e", "#33497f", 1] as const;
const KEYS = [
  key(0, 48, 46, ...NIGHT),
  key(5, 62, 34, ...NIGHT),
  key(6.5, -82, 16, lin("#ffb98a", 0.95), lin("#c3b6d6", 0.62), lin("#d9b3a0", 0.5), "#4a3550", "#f6e6d6", "#f3c4ae", "#ffd9a8", 0.18),
  key(9, -66, 36, lin("#ffeed0", 1.16), lin("#d9e8f2", 0.72), lin("#e6d6ba", 0.66), "#3a3a4c", "#f4eee1", "#a4d6ee", "#dff1f0", 0),
  key(13, -38, 56, lin("#fff5e0", 1.14), lin("#dfedf6", 0.72), lin("#e6d9c0", 0.66), "#3a3a4c", "#f4eee1", "#98d0ec", "#dbf0f2", 0),
  key(16.5, 58, 30, lin("#ffdca4", 0.98), lin("#cfdbe6", 0.6), lin("#dcc6a4", 0.52), "#43394a", "#f5ecdc", "#c5d9e0", "#fbe3bd", 0),
  key(18.2, 78, 14, lin("#ff9f6b", 1.02), lin("#a995c4", 0.6), lin("#c9958c", 0.48), "#3a2547", "#f5dcc8", "#e59a86", "#ffc48a", 0.35),
  key(19.4, 70, 20, lin("#b98bb8", 0.5), lin("#5a5f9e", 0.66), lin("#4a3f68", 0.5), "#120c2a", "#1a1d3a", "#4b3a72", "#a0607c", 0.85),
  key(21, 48, 42, ...NIGHT),
  key(24, 48, 46, ...NIGHT),
];

/** The real hour when it suits the theme, otherwise a typical day or night one. */
export function hourFor(dark: boolean, hour: number) {
  // Dusk is pink and lights the paper up, so the dark theme waits for full night.
  if (dark) return hour >= 21 || hour < 5 ? hour : 22;
  return hour >= 7 && hour <= 18 ? hour : 10;
}

/** Light at a given hour (0-24). */
export function lightAt(hour: number): Light {
  const t = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= t) i++;
  const [h0, a] = KEYS[i];
  const [h1, b] = KEYS[i + 1];
  const f = (t - h0) / (h1 - h0);
  const k = f * f * (3 - 2 * f);
  const mix = (x: number, y: number) => x + (y - x) * k;
  const m3 = (x: RGB, y: RGB) => x.map((v, j) => mix(v, y[j])) as RGB;
  return {
    az: mix(a.az, b.az), el: mix(a.el, b.el), night: mix(a.night, b.night),
    sun: m3(a.sun, b.sun), sky: m3(a.sky, b.sky), bounce: m3(a.bounce, b.bounce), shade: m3(a.shade, b.shade),
    page: m3(a.page, b.page), air: m3(a.air, b.air), horizon: m3(a.horizon, b.horizon),
  };
}
