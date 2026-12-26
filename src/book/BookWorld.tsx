import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAtlas } from "../atlas/context";
import type { Atlas, WordRef } from "../atlas/types";
import type { GalaxyLayout } from "../galaxy/layout";
import { useT } from "../i18n";
import { setTheme } from "../lib/motion";
import { isNoel } from "../lib/noel";
import { openWord, type Route } from "../lib/router";
import { store } from "../store/store";
import { hourFor } from "./light";
import type { BookScene, Chapter, Stamp } from "./scene";

type Page = Route["page"];
const ORDER: Page[] = ["today", "atlas", "practice", "reading", "me", "about", "learn"];
const chapterOf = (page: Page): Chapter => (page === "about" ? "atlas" : page);
const clock = () => new Date().getHours() + new Date().getMinutes() / 60;

/* What the pages tell the book, and what it tells them. */
let printed: WordRef[] = [];
let failed = false;
let live: BookScene | null = null;
/** Light up the scene behind the page for a moment. */
export const cheer = () => live?.cheer();
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
/** True once the book cannot be drawn, so the page shows its painting instead. */
export const useBookFailed = () => useSyncExternalStore(subscribe, () => failed, () => false);
/** Print these words as stamps. They stay put while the page is open, even if the plan moves on. */
export function useBookStamps(words: WordRef[]) {
  const [first] = useState(() => words.slice(0, 4));
  useEffect(() => {
    printed = first;
    tell();
  }, [first]);
}

let lesson = false;
/** Show the scene of a lesson behind this page while `on`. */
export function useLessonScene(on: boolean) {
  useEffect(() => {
    lesson = on;
    tell();
    return () => {
      lesson = false;
      tell();
    };
  }, [on]);
}

/** A quiet sky: one star in five, with a gold one for each word already met (until they are all gold). */
function sky(g: GalaxyLayout, met: number) {
  const keep = g.ids.map((_, i) => i).filter((i) => i % 5 === 0).sort((a, b) => g.seeds[a] - g.seeds[b]);
  const gold = [1, 0.74, 0.3];
  const rows = keep.map((i, k) => ({ i, gold: k < met }));
  return {
    n: rows.length,
    positions: new Float32Array(rows.flatMap(({ i }) => [...g.positions.subarray(i * 3, i * 3 + 3)])),
    colors: new Float32Array(rows.flatMap(({ i, gold: lit }) => (lit ? gold : [...g.colors.subarray(i * 3, i * 3 + 3)]))),
    // Larger seeds draw larger stars.
    seeds: new Float32Array(rows.map(({ i, gold: lit }) => (lit ? 0.92 + 0.08 * g.seeds[i] : g.seeds[i]))),
  };
}

/** A stamp in the Atlas leans toward the pointer. */
function leanTile(e: PointerEvent) {
  const tile = (e.target as Element).closest?.<HTMLElement>(".tile");
  if (!tile) return;
  const r = tile.getBoundingClientRect();
  tile.style.setProperty("--ax", (0.5 - (e.clientY - r.top) / r.height).toFixed(3));
  tile.style.setProperty("--ay", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
}

/** Lays the real buttons over the stamps and the compass in the picture. */
function placeButtons(s: BookScene, stamps: (HTMLElement | null)[], compass: HTMLElement | null) {
  stamps.forEach((el, i) => {
    if (!el) return;
    const b = s.stampBox(i);
    el.style.cssText = `transform:translate(${b.x}px,${b.y}px);width:${b.w}px;height:${b.h}px`;
  });
  const c = s.compassScreen();
  if (compass) compass.style.cssText = `transform:translate(${c.x - c.r}px,${c.y - c.r}px);width:${c.r * 2}px;height:${c.r * 2}px`;
}

/** What the page wants of the book now. */
type Latest = { atlas: Atlas; dark: boolean; page: Page; print: (words: WordRef[]) => Stamp[] };

/** The scene, opened at the page and hour of the moment; null if the page has gone meanwhile. */
async function createScene(cv: HTMLCanvasElement, latest: { readonly current: Latest }, gone: () => boolean) {
  // Fetched and worked out only now, so that the page itself does not wait for them.
  const [{ BookScene }, { layoutOf }, { detectQuality }] = await Promise.all([import("./scene"), import("../galaxy/layout"), import("../galaxy/engine")]);
  if (gone()) return null;
  const { atlas, dark, page, print } = latest.current;
  const s = new BookScene(cv, {
    art: `${import.meta.env.BASE_URL}brand/book`,
    stamps: print(printed),
    stars: sky(layoutOf(atlas), Object.keys(store.get().progress.cards).length),
    low: detectQuality() === "low",
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    noel: isNoel(),
  });
  s.go(chapterOf(page), 1);
  s.setHour(hourFor(dark, clock()));
  return s;
}

/** The one book behind every page. A page places it with a [data-book] box; without one the camera rests on the paper. */
export function BookWorld({ page, dark, word }: { page: Page; dark: boolean; word: string | null }) {
  const t = useT();
  const atlas = useAtlas();
  const words = useSyncExternalStore(subscribe, () => printed, () => printed);
  const off = useBookFailed();
  const inLesson = useSyncExternalStore(subscribe, () => lesson, () => false);
  const shown: Page = inLesson && page === "practice" ? "learn" : page;
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<BookScene | null>(null);
  const stamps = useRef<(HTMLButtonElement | null)[]>([]);
  const compass = useRef<HTMLButtonElement>(null);
  const measure = useRef(() => {});
  const print = (list: WordRef[]) => list.map((w) => ({ id: w.id, word: w.word, level: atlas.cefr[w.cefr], img: atlas.img(w) }));
  const latest = useRef<Latest>({ atlas, dark, page: shown, print });
  latest.current = { atlas, dark, page: shown, print };

  useEffect(() => {
    const host = box.current;
    if (!host) return;
    const cv = document.createElement("canvas");
    cv.setAttribute("aria-hidden", "true");
    host.insertBefore(cv, host.firstChild);
    let gone = false;
    const fail = () => {
      if (gone) return;
      failed = true;
      tell();
    };
    measure.current = () => {
      const r = document.querySelector("[data-book]")?.getBoundingClientRect();
      scene.current?.setView(r && r.width > 0 ? { x: r.left, y: r.top + scrollY, w: r.width, h: r.height } : null, scrollY);
    };
    const look = () => measure.current();
    const lean = (e: PointerEvent) => {
      // Behind an open sheet the book is a blur, and each frame of it would have to be blurred again.
      if (e.pointerType !== "mouse" || document.documentElement.classList.contains("is-locked")) return;
      scene.current?.setTilt((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
      leanTile(e);
    };
    const ro = new ResizeObserver(look);
    const size = new ResizeObserver(() => scene.current?.resize());
    void (async () => {
      const s = await createScene(cv, latest, () => gone);
      if (!s) return;
      scene.current = live = s;
      cv.addEventListener("webglcontextlost", fail);
      s.onFrame = () => {
        host.style.setProperty("--desk", s.desk.toFixed(3));
        host.classList.toggle("is-hot", s.hot);
        if (s.hot) placeButtons(s, stamps.current, compass.current);
      };
      s.resize();
      look();
      size.observe(cv);
      await s.loadArt();
      if (gone) return;
      s.open();
      host.classList.add("is-ready");
    })().catch(fail);
    ro.observe(document.body);
    addEventListener("scroll", look, { passive: true });
    addEventListener("pointermove", lean, { passive: true });
    return () => {
      gone = true;
      ro.disconnect();
      size.disconnect();
      removeEventListener("scroll", look);
      removeEventListener("pointermove", lean);
      scene.current?.destroy();
      scene.current = live = null;
      cv.remove();
    };
  }, [atlas.words, off]);

  const from = useRef(shown);
  useEffect(() => {
    if (from.current !== shown) scene.current?.go(chapterOf(shown), ORDER.indexOf(shown) > ORDER.indexOf(from.current) ? 1 : -1);
    from.current = shown;
    measure.current();
  }, [shown]);
  useEffect(() => void scene.current?.setStamps(latest.current.print(words)), [words]);
  // A stamp click pauses the scene; carry on once its word is closed.
  useEffect(() => {
    if (!word) scene.current?.wake();
  }, [word]);
  useEffect(() => scene.current?.setHour(hourFor(dark, clock()), true), [dark]);

  if (off) return null;
  const theme = t(dark ? "toggle_theme_light" : "toggle_theme_dark");
  return (
    <div className="world" ref={box} data-lesson={shown !== page || undefined}>
      {page === "today" &&
        words.map((w, i) => (
          <button
            key={w.id}
            ref={(el) => void (stamps.current[i] = el)}
            onClick={() => {
              scene.current?.pause();
              openWord(w.id);
            }}
            onPointerEnter={() => scene.current?.setHover(i)}
            onPointerLeave={() => scene.current?.setHover(-1)}
            onFocus={() => scene.current?.setHover(i)}
            onBlur={() => scene.current?.setHover(-1)}
            aria-label={w.word}
            lang="en"
          />
        ))}
      {page === "today" && <button ref={compass} className="book-compass" onClick={() => setTheme(dark ? "light" : "dark")} aria-label={theme} title={theme} />}
    </div>
  );
}
