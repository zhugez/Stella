import { useEffect, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import type { WordRef } from "../atlas/types";
import { detectQuality } from "../galaxy/engine";
import { useGalaxyLayout } from "../galaxy/Galaxy";
import type { GalaxyLayout } from "../galaxy/layout";
import { useT } from "../i18n";
import { openWord, useLocation } from "../lib/router";
import { store } from "../store/store";
import { hourFor } from "./light";
import type { BookScene } from "./scene";

const clock = () => new Date().getHours() + new Date().getMinutes() / 60;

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

/** The pop-up book, with real buttons laid over its stamps and compass. */
export function BookStage({ words, dark, onFail }: { words: WordRef[]; dark: boolean; onFail: () => void }) {
  const t = useT();
  const atlas = useAtlas();
  const stars = useGalaxyLayout();
  // The printed stamps stay put while the page is open, even if the plan moves on.
  const [shown] = useState(() => words.slice(0, 4).map((w) => ({ id: w.id, word: w.word, level: atlas.cefr[w.cefr], img: atlas.img(w) })));
  const { word } = useLocation();
  const [ready, setReady] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<BookScene | null>(null);
  const stamps = useRef<(HTMLButtonElement | null)[]>([]);
  const compass = useRef<HTMLButtonElement>(null);
  const latest = useRef({ dark, onFail });
  latest.current = { dark, onFail };

  useEffect(() => {
    const host = box.current!;
    const hero = host.parentElement!;
    const cv = document.createElement("canvas");
    cv.setAttribute("aria-hidden", "true");
    host.insertBefore(cv, host.firstChild);
    let gone = false;
    const fail = () => !gone && latest.current.onFail();
    const lean = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const r = hero.getBoundingClientRect();
      scene.current?.setTilt(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
    };
    const level = () => scene.current?.setTilt(0, 0);
    const ro = new ResizeObserver(() => scene.current?.resize());
    void (async () => {
      const { BookScene } = await import("./scene");
      if (gone) return;
      const s = new BookScene(cv, {
        art: `${import.meta.env.BASE_URL}brand/book`,
        stamps: shown,
        stars: sky(stars, Object.keys(store.get().progress.cards).length),
        low: detectQuality() === "low",
        reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
      });
      scene.current = s;
      cv.addEventListener("webglcontextlost", fail);
      s.onFrame = () => {
        shown.forEach((_, i) => {
          const el = stamps.current[i];
          const b = s.stampBox(i);
          if (el) el.style.cssText = `transform:translate(${b.x}px,${b.y}px);width:${b.w}px;height:${b.h}px`;
        });
        const c = s.compassScreen();
        if (compass.current) compass.current.style.cssText = `transform:translate(${c.x - c.r}px,${c.y - c.r}px);width:${c.r * 2}px;height:${c.r * 2}px`;
      };
      s.setHour(hourFor(latest.current.dark, clock()));
      s.resize();
      ro.observe(cv);
      await s.loadArt();
      if (gone) return;
      s.open();
      setReady(true);
    })().catch(fail);
    hero.addEventListener("pointermove", lean);
    hero.addEventListener("pointerleave", level);
    return () => {
      gone = true;
      ro.disconnect();
      hero.removeEventListener("pointermove", lean);
      hero.removeEventListener("pointerleave", level);
      scene.current?.destroy();
      scene.current = null;
      cv.remove();
    };
  }, [shown, stars]);

  // A stamp click pauses the scene; carry on once its word is closed.
  useEffect(() => {
    if (!word) scene.current?.wake();
  }, [word]);

  useEffect(() => scene.current?.setHour(hourFor(dark, clock()), true), [dark]);

  return (
    <div className={`book-stage ${ready ? "is-ready" : ""}`} ref={box}>
      {shown.map((w, i) => (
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
      <button ref={compass} className="book-compass" onClick={() => store.settings({ theme: dark ? "light" : "dark" })} aria-label={t(dark ? "toggle_theme_light" : "toggle_theme_dark")} title={t(dark ? "toggle_theme_light" : "toggle_theme_dark")} />
    </div>
  );
}
