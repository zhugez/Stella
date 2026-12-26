import { Crosshair, Minus, Plus, RotateCcw, Share2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useAtlas } from "../atlas/context";
import type { WordRef } from "../atlas/types";
import { topicLabel, useT } from "../i18n";
import { openWord } from "../lib/router";
import { cue, playFile } from "../lib/sound";
import { isMastered } from "../store/srs";
import { store, useStore } from "../store/store";
import { Illustration } from "../ui/Illustration";
import { detectQuality, GalaxyEngine } from "./engine";
import { layoutOf, TOPIC_COLORS, type GalaxyLayout } from "./layout";
import { shareGalaxy } from "./share";

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Brightness of every star from the learner's memory state. */
function starStates(layout: GalaxyLayout, cards: Record<string, { st: number; s: number } | undefined>, highlight?: Set<string>) {
  const out = new Float32Array(layout.n);
  layout.ids.forEach((id, i) => {
    if (highlight?.has(id)) out[i] = 3;
    else {
      const c = cards[id];
      out[i] = c ? (isMastered(c as never) ? 2 : 1) : 0;
    }
  });
  return out;
}

/** Learned words of a topic form its constellation: each star joins the nearest one already in it. */
function constellations(layout: GalaxyLayout, states: Float32Array) {
  const groups = new Map<number, number[]>();
  states.forEach((s, i) => {
    if (s <= 0) return;
    const group = groups.get(layout.topics[i]);
    if (group) group.push(i);
    else groups.set(layout.topics[i], [i]);
  });
  const p = layout.positions;
  /** Distance squared. */
  const far = (a: number, b: number) => (p[a * 3] - p[b * 3]) ** 2 + (p[a * 3 + 1] - p[b * 3 + 1]) ** 2 + (p[a * 3 + 2] - p[b * 3 + 2]) ** 2;
  const pairs: number[] = [];
  // ponytail: quadratic per topic, fine for the few hundred words a topic holds.
  for (const group of groups.values()) {
    const left = group.map((i) => ({ i, to: i, d: Infinity }));
    let [last] = left.splice(0, 1);
    while (left.length) {
      let next = 0;
      left.forEach((star, k) => {
        const d = far(star.i, last.i);
        if (d < star.d) [star.to, star.d] = [last.i, d];
        if (star.d < left[next].d) next = k;
      });
      [last] = left.splice(next, 1);
      if (last.d < 0.22 ** 2) pairs.push(last.i, last.to);
    }
  }
  return pairs;
}

const zoom = (eng: GalaxyEngine, by: number) => void (eng.cam.dist = Math.max(0.35, Math.min(4.2, eng.cam.dist * by)));
const KEYS: Record<string, (eng: GalaxyEngine) => void> = {
  ArrowLeft: (eng) => void (eng.cam.yaw -= 0.12),
  ArrowRight: (eng) => void (eng.cam.yaw += 0.12),
  ArrowUp: (eng) => void (eng.cam.pitch = Math.min(1.45, eng.cam.pitch + 0.08)),
  ArrowDown: (eng) => void (eng.cam.pitch = Math.max(0.12, eng.cam.pitch - 0.08)),
  "+": (eng) => zoom(eng, 0.85),
  "=": (eng) => zoom(eng, 0.85),
  "-": (eng) => zoom(eng, 1.18),
};

/** Puts the topic names in the sky, nearest first; one that would cover another stays hidden. */
function placeLabels(eng: GalaxyEngine, layout: GalaxyLayout, cv: HTMLCanvasElement, box: HTMLElement, widths: Record<string, number>) {
  const kids = box.children as HTMLCollectionOf<HTMLElement>;
  const placed: { x: number; y: number; w: number }[] = [];
  const [W, H] = [cv.clientWidth, cv.clientHeight];
  // Labels keep clear of the counter, the buttons and, on phones, the notebook badge.
  const taken = [...box.parentElement!.querySelectorAll<HTMLElement>(".galaxy-hud > *, .galaxy-controls")].map((e) => e.getBoundingClientRect());
  const at = box.getBoundingClientRect();
  const clear = (x: number, y: number, w: number) =>
    y < H - (W < 600 ? 92 : 56) &&
    taken.every((r) => x + w / 2 < r.left - at.left - 6 || x - w / 2 > r.right - at.left + 6 || y + 13 < r.top - at.top - 6 || y - 13 > r.bottom - at.top + 6);
  layout.topicCenters
    .map(([x, y, z], t) => ({ el: kids[t], p: eng.toScreen(x, y, z) }))
    .sort((a, b) => (a.p?.depth ?? 99) - (b.p?.depth ?? 99))
    .forEach(({ el, p }) => {
      if (!el) return;
      const w = (widths[el.textContent ?? ""] ??= el.offsetWidth);
      // Slide a label in from the edge, unless its topic is off screen.
      const x = p ? Math.max(w / 2 + 8, Math.min(W - w / 2 - 8, p.x)) : 0;
      const free = p && p.x > 0 && p.x < W && clear(x, p.y, w) && placed.every((q) => Math.abs(q.x - x) > (q.w + w) / 2 + 10 || Math.abs(q.y - p.y) > 26);
      el.style.opacity = free ? "1" : "0";
      el.style.visibility = free ? "visible" : "hidden";
      if (!p) return;
      el.style.transform = `translate(${x}px, ${p.y}px) translate(-50%, -50%)`;
      if (free) placed.push({ x, y: p.y, w });
    });
}

type Hover = { ref: WordRef; x: number; y: number };

/** Dragging, pinching and pointing in the full galaxy. */
function usePointer(canvas: RefObject<HTMLCanvasElement | null>, engine: RefObject<GalaxyEngine | null>, hovered: string | undefined, setHover: (hover: Hover | null) => void) {
  const atlas = useAtlas();
  const drag = useRef<{ x: number; y: number; moved: number; pinch?: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const lastTwinkle = useRef(0);
  const dwell = useRef(0);
  useEffect(() => () => window.clearTimeout(dwell.current), []);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onMove = (e: React.PointerEvent) => {
    const eng = engine.current;
    if (!eng) return;
    const p = local(e);
    const ps = pointers.current;
    if (ps.has(e.pointerId)) {
      const prev = ps.get(e.pointerId)!;
      ps.set(e.pointerId, p);
      if (ps.size === 2) {
        const [a, b] = [...ps.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (drag.current?.pinch) zoom(eng, drag.current.pinch / dist);
        if (drag.current) drag.current.pinch = dist;
        return;
      }
      if (drag.current) {
        const dx = p.x - prev.x;
        const dy = p.y - prev.y;
        drag.current.moved += Math.abs(dx) + Math.abs(dy);
        eng.cam.yaw -= dx * 0.006;
        eng.cam.pitch = Math.max(0.12, Math.min(1.45, eng.cam.pitch + dy * 0.005));
      }
      return;
    }
    if (e.pointerType !== "mouse") return;
    // Only reveal a star once the cursor rests on it, so sweeping across the
    // galaxy doesn't flicker through dozens of cards (and sounds).
    const i = eng.pick(p.x, p.y);
    eng.hover = i;
    window.clearTimeout(dwell.current);
    if (i < 0) {
      dwell.current = window.setTimeout(() => setHover(null), 260);
      return;
    }
    const ref = atlas.words[i];
    if (hovered === ref.id) return;
    dwell.current = window.setTimeout(() => {
      setHover({ ref, x: p.x, y: p.y });
      const now = performance.now();
      if (now - lastTwinkle.current > 400) {
        lastTwinkle.current = now;
        void cue("twinkle");
      }
    }, 120);
  };

  const onDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    // Two fingers are never a tap, however little they move.
    drag.current = { ...local(e), moved: pointers.current.size > 1 ? Infinity : 0 };
  };

  const onUp = (e: React.PointerEvent) => {
    const eng = engine.current;
    const d = drag.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size) return;
    drag.current = null;
    if (!eng || !d) return;
    const p = local(e);
    const i = d.moved > 8 ? -1 : eng.pick(p.x, p.y, e.pointerType === "mouse" ? 16 : 26);
    if (i < 0) return setHover(null);
    const ref = atlas.words[i];
    if (e.pointerType !== "mouse" && hovered !== ref.id) {
      // First tap previews, second tap opens.
      eng.hover = i;
      setHover({ ref, x: p.x, y: p.y });
      void cue("twinkle");
      return;
    }
    eng.flyTo(i);
    void cue("fly");
    window.setTimeout(() => openWord(ref.id), 350);
  };

  const onWheel = (e: React.WheelEvent) => {
    const eng = engine.current;
    if (!eng) return;
    zoom(eng, Math.exp(e.deltaY * 0.0012));
  };

  const onLeave = (e: React.PointerEvent) => {
    // A finger leaves as soon as it is lifted, and the card it has just opened has to stay.
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(dwell.current);
    if (engine.current) engine.current.hover = -1;
    setHover(null);
  };
  return { onPointerMove: onMove, onPointerDown: onDown, onPointerUp: onUp, onPointerCancel: onUp, onPointerLeave: onLeave, onWheel };
}

/** Session summary: stars light up one after another, then a soft voice line. */
function useIgnition(engine: RefObject<GalaxyEngine | null>, layout: GalaxyLayout, highlightSet: Set<string>, ignite?: boolean) {
  useEffect(() => {
    const eng = engine.current;
    if (!eng || !ignite || !highlightSet.size) return;
    const ids = [...highlightSet].filter((id) => layout.index.has(id));
    eng.frameStars(ids.map((id) => layout.index.get(id)!));
    eng.autoRotate = 0.02;
    const sfx = store.get().settings.sfx;
    const timers = ids.map((id, k) =>
      window.setTimeout(() => {
        eng.setState(layout.index.get(id)!, 3);
        if (sfx && k < 12) void cue("ignite");
      }, 1400 + k * 180),
    );
    const voice = window.setTimeout(() => sfx && void playFile("voice-galaxy-lit.mp3", 0.9), 1600 + ids.length * 180);
    return () => {
      timers.forEach(clearTimeout);
      clearTimeout(voice);
    };
  }, [engine, ignite, highlightSet, layout]);
}

/** First visit to the full galaxy: one quiet sentence explaining what it is. */
function useHello(on: boolean) {
  useEffect(() => {
    if (!on) return;
    try {
      if (localStorage.getItem("word-atlas:galaxy-hello")) return;
      localStorage.setItem("word-atlas:galaxy-hello", "1");
    } catch {
      return;
    }
    const t = window.setTimeout(() => store.get().settings.sfx && void playFile("voice-galaxy-hello.mp3", 0.9), 900);
    return () => clearTimeout(t);
  }, [on]);
}

function Hud({ lit, total, topic }: { lit: number; total: number; topic?: string }) {
  const t = useT();
  return (
    <div className="galaxy-hud">
      <p>
        <b>{lit.toLocaleString()}</b> / {total.toLocaleString()} {t("galaxy_stars_lit")}
        {topic && <> · {topicLabel(t, topic)}</>}
      </p>
      <ul className="galaxy-legend" aria-hidden="true">
        <li>
          <i className="lg-dust" />
          {t("status_unlearned")}
        </li>
        <li>
          <i className="lg-learning" />
          {t("status_learning")}
        </li>
        <li>
          <i className="lg-mastered" />
          {t("status_mastered")}
        </li>
      </ul>
    </div>
  );
}

const countLit = (ids: string[], cards: Record<string, unknown>) => ids.reduce((n, id) => n + (cards[id] ? 1 : 0), 0);

type Mode = "full" | "mini";

/** The engine that draws on the canvas, for as long as the canvas is there. */
function useEngine(canvas: RefObject<HTMLCanvasElement | null>, labels: RefObject<HTMLElement | null>, layout: GalaxyLayout, mode: Mode, ignite?: boolean) {
  const engine = useRef<GalaxyEngine | null>(null);
  const [fallback, setFallback] = useState(false);
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const eng = new GalaxyEngine(cv, layout, {
      quality: detectQuality(),
      // Beside the text in the wide panel on Today.
      shift: mode === "mini" && !ignite && cv.clientWidth > 760 ? 0.36 : 0,
      reducedMotion: reduced(),
      preserve: mode === "full",
      autoRotate: mode === "mini" ? 0.06 : 0.025,
      maxFps: mode === "mini" ? 30 : undefined,
    });
    engine.current = eng;
    setFallback(!eng.webgl);
    eng.resize();
    if (mode === "mini") eng.cam.dist = eng.baseDist() * 0.92;
    const ro = new ResizeObserver(() => eng.resize());
    ro.observe(cv);
    // Only animate while the canvas is on screen and the tab is visible.
    let seen = false;
    const sync = () => (seen && !document.hidden ? eng.start() : eng.stop());
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      sync();
    });
    io.observe(cv);
    document.addEventListener("visibilitychange", sync);
    const widths: Record<string, number> = {};
    if (mode === "full") {
      eng.onFrame = () => labels.current && placeLabels(eng, layout, cv, labels.current, widths);
    }
    return () => {
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
      eng.destroy();
      engine.current = null;
    };
  }, [canvas, labels, layout, mode, ignite]);

  useEffect(() => {
    const eng = engine.current;
    if (!eng) return;
    const system = matchMedia("(prefers-color-scheme: dark)");
    const sync = () => (eng.paper = theme === "light" || (theme === "system" && !system.matches));
    sync();
    if (theme !== "system") return;
    system.addEventListener("change", sync);
    return () => system.removeEventListener("change", sync);
  }, [theme, layout, mode, ignite]);
  return { engine, fallback };
}

function Tip({ hover, width }: { hover: Hover; width: number }) {
  const atlas = useAtlas();
  return (
    <button
      className="galaxy-tip"
      style={{ transform: `translate(${Math.min(hover.x + 18, width - 260)}px, ${Math.max(8, hover.y - 46)}px)` }}
      onClick={() => openWord(hover.ref.id)}
    >
      <Illustration src={atlas.img(hover.ref, "thumb")} word={hover.ref.word} topic={hover.ref.topic} />
      <span>
        <b lang="en">{hover.ref.word}</b>
        <small>{hover.ref.zh}</small>
      </span>
    </button>
  );
}

function Controls({ engine, canvas, layout, lit, onReset }: { engine: RefObject<GalaxyEngine | null>; canvas: RefObject<HTMLCanvasElement | null>; layout: GalaxyLayout; lit: number; onReset: () => void }) {
  const t = useT();
  return (
    <div className="galaxy-controls">
      <button className="icon-btn" onClick={() => engine.current && zoom(engine.current, 0.8)} aria-label={t("zoom_in")}>
        <Plus size={18} />
      </button>
      <button className="icon-btn" onClick={() => engine.current && zoom(engine.current, 1.25)} aria-label={t("zoom_out")}>
        <Minus size={18} />
      </button>
      <button
        className="icon-btn"
        onClick={() => {
          onReset();
          engine.current?.reset();
          engine.current?.replayIntro();
          void cue("fly");
        }}
        aria-label={t("reset_view")}
      >
        <RotateCcw size={17} />
      </button>
      <button
        className="icon-btn"
        onClick={() => {
          const ids = Object.keys(store.get().progress.cards).filter((id) => layout.index.has(id));
          engine.current?.flyTo(layout.index.get(ids[Math.floor(Math.random() * ids.length)] ?? layout.ids[0])!);
          void cue("fly");
        }}
        aria-label={t("fly_to_lit_star")}
      >
        <Crosshair size={17} />
      </button>
      <button className="icon-btn" onClick={() => canvas.current && shareGalaxy(canvas.current, lit, layout.n, engine.current?.paper ?? false)} aria-label={t("share_my_galaxy")}>
        <Share2 size={17} />
      </button>
    </div>
  );
}

export function Galaxy({
  mode = "full",
  highlight,
  ignite,
  className = "",
  focus,
}: {
  mode?: Mode;
  /** Words to show as today's gold stars. */
  highlight?: string[];
  /** Light the highlighted stars one by one (session summary). */
  ignite?: boolean;
  className?: string;
  /** Fly to this word once ready. */
  focus?: string | null;
}) {
  const t = useT();
  const atlas = useAtlas();
  const layout = layoutOf(atlas);
  const cards = useStore((s) => s.progress.cards);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const { engine, fallback } = useEngine(canvas, labels, layout, mode, ignite);
  const [hover, setHover] = useState<Hover | null>(null);
  const [topic, setTopic] = useState(-1);
  const visit = (ti: number) => {
    setTopic(ti);
    if (ti < 0) engine.current?.reset();
    else engine.current?.visit(ti);
    void cue("fly");
  };
  const highlightSet = useMemo(() => new Set(highlight ?? []), [highlight]);

  // Brightness follows memory state; in ignite mode today's stars start dark.
  useEffect(() => {
    const eng = engine.current;
    if (!eng) return;
    const states = starStates(layout, cards, ignite ? undefined : highlightSet);
    if (ignite) highlightSet.forEach((id) => {
      const i = layout.index.get(id);
      if (i !== undefined) states[i] = 0;
    });
    eng.setStates(states);
    eng.setLinks(ignite ? [] : constellations(layout, states));
  }, [engine, layout, cards, highlightSet, ignite]);

  useIgnition(engine, layout, highlightSet, ignite);
  useHello(mode === "full");

  useEffect(() => {
    if (!focus) return;
    const i = layout.index.get(focus);
    if (i !== undefined) {
      engine.current?.flyTo(i);
      void cue("fly");
    }
  }, [engine, focus, layout]);

  const pointer = usePointer(canvas, engine, hover?.ref.id, setHover);
  useEffect(() => {
    // Wheel zoom must not scroll the page while over the galaxy.
    const cv = canvas.current;
    if (!cv || mode !== "full") return;
    const stop = (e: WheelEvent) => e.preventDefault();
    cv.addEventListener("wheel", stop, { passive: false });
    return () => cv.removeEventListener("wheel", stop);
  }, [mode]);

  const lit = useMemo(() => countLit(layout.ids, cards), [layout, cards]);
  // The counter follows the chosen topic.
  const own = useMemo(() => {
    if (topic < 0) return { n: layout.n, lit };
    const ids = layout.ids.filter((_, i) => layout.topics[i] === topic);
    return { n: ids.length, lit: countLit(ids, cards) };
  }, [layout, cards, topic, lit]);

  if (mode === "mini")
    return (
      <div className={`galaxy galaxy-mini ${className}`}>
        <canvas ref={canvas} aria-hidden="true" />
        {fallback && <span className="galaxy-fallback" />}
      </div>
    );

  return (
    <div className={`galaxy galaxy-full ${className}`}>
      <canvas
        ref={canvas}
        {...pointer}
        role="img"
        aria-label={t("galaxy_aria").replace("{n}", String(layout.n)).replace("{lit}", String(lit))}
        tabIndex={0}
        onKeyDown={(e) => engine.current && KEYS[e.key]?.(engine.current)}
      />
      <div className="galaxy-labels" ref={labels} role="group" aria-label={t("topic_group")}>
        {atlas.topics.map(([key, name], ti) => (
          <button key={key} type="button" className={topic === ti ? "is-on" : ""} aria-pressed={topic === ti} style={{ "--c": TOPIC_COLORS[ti % TOPIC_COLORS.length] } as React.CSSProperties} onClick={() => visit(topic === ti ? -1 : ti)}>
            {topicLabel(t, name)}
          </button>
        ))}
      </div>
      {hover && <Tip hover={hover} width={canvas.current?.clientWidth ?? 0} />}
      <Hud lit={own.lit} total={own.n} topic={topic < 0 ? undefined : atlas.topics[topic][1]} />
      <Controls engine={engine} canvas={canvas} layout={layout} lit={lit} onReset={() => setTopic(-1)} />
      <p className="galaxy-hint">{t("galaxy_controls_hint")}</p>
    </div>
  );
}
