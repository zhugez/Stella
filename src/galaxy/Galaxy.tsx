import { Crosshair, Minus, Plus, RotateCcw, Share2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import type { WordRef } from "../atlas/types";
import { topicLabel, useT } from "../i18n";
import { openWord } from "../lib/router";
import { cue, playFile } from "../lib/sound";
import { isMastered } from "../store/srs";
import { store, useStore } from "../store/store";
import { Illustration } from "../ui/Illustration";
import { detectQuality, GalaxyEngine } from "./engine";
import { layoutGalaxy, TOPIC_COLORS, type GalaxyLayout } from "./layout";
import { shareGalaxy } from "./share";

// Keyed by the word list: adding a note makes a new atlas object but the same words.
const layouts = new WeakMap<object, GalaxyLayout>();
export function useGalaxyLayout() {
  const atlas = useAtlas();
  return useMemo(() => {
    let l = layouts.get(atlas.words);
    if (!l) {
      l = layoutGalaxy(atlas);
      layouts.set(atlas.words, l);
    }
    return l;
  }, [atlas]);
}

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
  states.forEach((s, i) => s > 0 && groups.set(layout.topics[i], [...(groups.get(layout.topics[i]) ?? []), i]));
  const p = layout.positions;
  const far = (a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
  const pairs: number[] = [];
  // ponytail: quadratic per topic, fine for the few hundred words a topic holds.
  for (const [first, ...rest] of groups.values()) {
    const best = new Map(rest.map((i) => [i, { to: first, d: far(i, first) }]));
    while (best.size) {
      const [i, link] = [...best].reduce((a, b) => (b[1].d < a[1].d ? b : a));
      best.delete(i);
      if (link.d < 0.22) pairs.push(i, link.to);
      for (const [j, l] of best) if (far(i, j) < l.d) best.set(j, { to: i, d: far(i, j) });
    }
  }
  return pairs;
}

export function Galaxy({
  mode = "full",
  highlight,
  ignite,
  className = "",
  focus,
}: {
  mode?: "full" | "mini";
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
  const layout = useGalaxyLayout();
  const cards = useStore((s) => s.progress.cards);
  const theme = useStore((s) => s.settings.theme);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<GalaxyEngine | null>(null);
  const labels = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ ref: WordRef; x: number; y: number } | null>(null);
  const [fallback, setFallback] = useState(false);
  const [topic, setTopic] = useState(-1);
  const visit = (ti: number) => {
    setTopic(ti);
    if (ti < 0) engine.current?.reset();
    else engine.current?.visit(ti);
    if (store.get().settings.sfx) void cue("fly");
  };
  const highlightSet = useMemo(() => new Set(highlight ?? []), [highlight]);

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
      eng.onFrame = () => {
        const box = labels.current;
        if (!box) return;
        const kids = box.children as HTMLCollectionOf<HTMLElement>;
        // Nearest first; a label that would cover one already placed stays hidden.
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
      };
    }
    return () => {
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
      eng.destroy();
      engine.current = null;
    };
  }, [layout, mode, ignite]);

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
  }, [layout, cards, highlightSet, ignite]);

  // Session summary: stars light up one after another, then a soft voice line.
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
  }, [ignite, highlightSet, layout]);

  useEffect(() => {
    if (!focus) return;
    const i = layout.index.get(focus);
    if (i !== undefined) {
      engine.current?.flyTo(i);
      if (store.get().settings.sfx) void cue("fly");
    }
  }, [focus, layout]);

  // First visit to the full galaxy: one quiet sentence explaining what it is.
  useEffect(() => {
    if (mode !== "full") return;
    try {
      if (localStorage.getItem("word-atlas:galaxy-hello")) return;
      localStorage.setItem("word-atlas:galaxy-hello", "1");
    } catch {
      return;
    }
    const t = window.setTimeout(() => store.get().settings.sfx && void playFile("voice-galaxy-hello.mp3", 0.9), 900);
    return () => clearTimeout(t);
  }, [mode]);

  /* ---------- interaction (full mode) ---------- */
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
        if (drag.current?.pinch) eng.cam.dist = clampDist(eng.cam.dist * (drag.current.pinch / dist));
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
    if (hover?.ref.id === ref.id) return;
    dwell.current = window.setTimeout(() => {
      setHover({ ref, x: p.x, y: p.y });
      const now = performance.now();
      if (store.get().settings.sfx && now - lastTwinkle.current > 400) {
        lastTwinkle.current = now;
        void cue("twinkle");
      }
    }, 120);
  };

  const onDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    drag.current = { ...local(e), moved: 0 };
  };

  const onUp = (e: React.PointerEvent) => {
    const eng = engine.current;
    const d = drag.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size) return;
    drag.current = null;
    if (!eng || !d || d.moved > 8) return;
    const p = local(e);
    const i = eng.pick(p.x, p.y, e.pointerType === "mouse" ? 16 : 26);
    if (i < 0) return;
    const ref = atlas.words[i];
    if (e.pointerType !== "mouse" && hover?.ref.id !== ref.id) {
      // First tap previews, second tap opens.
      eng.hover = i;
      setHover({ ref, x: p.x, y: p.y });
      if (store.get().settings.sfx) void cue("twinkle");
      return;
    }
    eng.flyTo(i);
    if (store.get().settings.sfx) void cue("fly");
    window.setTimeout(() => openWord(ref.id), 350);
  };

  const onWheel = (e: React.WheelEvent) => {
    const eng = engine.current;
    if (!eng) return;
    eng.cam.dist = clampDist(eng.cam.dist * Math.exp(e.deltaY * 0.0012));
  };

  useEffect(() => {
    // Wheel zoom must not scroll the page while over the galaxy.
    const cv = canvas.current;
    if (!cv || mode !== "full") return;
    const stop = (e: WheelEvent) => e.preventDefault();
    cv.addEventListener("wheel", stop, { passive: false });
    return () => cv.removeEventListener("wheel", stop);
  }, [mode]);

  const lit = useMemo(() => layout.ids.reduce((n, id) => n + (cards[id] ? 1 : 0), 0), [layout, cards]);
  // The counter follows the chosen topic.
  const own = useMemo(() => {
    const ids = topic < 0 ? layout.ids : layout.ids.filter((_, i) => layout.topics[i] === topic);
    return { n: ids.length, lit: ids.reduce((n, id) => n + (cards[id] ? 1 : 0), 0) };
  }, [layout, cards, topic]);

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
        onPointerMove={onMove}
        onPointerDown={onDown}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={() => {
          if (engine.current) engine.current.hover = -1;
          setHover(null);
        }}
        onWheel={onWheel}
        role="img"
        aria-label={t("galaxy_aria").replace("{n}", String(layout.n)).replace("{lit}", String(lit))}
        tabIndex={0}
        onKeyDown={(e) => {
          const eng = engine.current;
          if (!eng) return;
          if (e.key === "ArrowLeft") eng.cam.yaw -= 0.12;
          if (e.key === "ArrowRight") eng.cam.yaw += 0.12;
          if (e.key === "ArrowUp") eng.cam.pitch = Math.min(1.45, eng.cam.pitch + 0.08);
          if (e.key === "ArrowDown") eng.cam.pitch = Math.max(0.12, eng.cam.pitch - 0.08);
          if (e.key === "+" || e.key === "=") eng.cam.dist = clampDist(eng.cam.dist * 0.85);
          if (e.key === "-") eng.cam.dist = clampDist(eng.cam.dist * 1.18);
        }}
      />
      <div className="galaxy-labels" ref={labels} role="group" aria-label={t("topic_group")}>
        {atlas.topics.map(([key, name], ti) => (
          <button key={key} type="button" className={topic === ti ? "is-on" : ""} aria-pressed={topic === ti} style={{ "--c": TOPIC_COLORS[ti % TOPIC_COLORS.length] } as React.CSSProperties} onClick={() => visit(topic === ti ? -1 : ti)}>
            {topicLabel(t, name)}
          </button>
        ))}
      </div>
      {hover && (
        <button
          className="galaxy-tip"
          style={{ transform: `translate(${Math.min(hover.x + 18, (canvas.current?.clientWidth ?? 0) - 260)}px, ${Math.max(8, hover.y - 46)}px)` }}
          onClick={() => openWord(hover.ref.id)}
        >
          <Illustration src={atlas.img(hover.ref, "thumb")} word={hover.ref.word} topic={hover.ref.topic} />
          <span>
            <b lang="en">{hover.ref.word}</b>
            <small>{hover.ref.zh}</small>
          </span>
        </button>
      )}
      <div className="galaxy-hud">
        <p>
          <b>{own.lit.toLocaleString()}</b> / {own.n.toLocaleString()} {t("galaxy_stars_lit")}
          {topic >= 0 && <> · {topicLabel(t, atlas.topics[topic][1])}</>}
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
      <div className="galaxy-controls">
        <button className="icon-btn" onClick={() => engine.current && (engine.current.cam.dist = clampDist(engine.current.cam.dist * 0.8))} aria-label={t("zoom_in")}>
          <Plus size={18} />
        </button>
        <button className="icon-btn" onClick={() => engine.current && (engine.current.cam.dist = clampDist(engine.current.cam.dist * 1.25))} aria-label={t("zoom_out")}>
          <Minus size={18} />
        </button>
        <button
          className="icon-btn"
          onClick={() => {
            setTopic(-1);
            engine.current?.reset();
            engine.current?.replayIntro();
            if (store.get().settings.sfx) void cue("fly");
          }}
          aria-label={t("reset_view")}
        >
          <RotateCcw size={17} />
        </button>
        <button
          className="icon-btn"
          onClick={() => {
            const ids = Object.keys(cards).filter((id) => layout.index.has(id));
            const pick = ids[Math.floor(Math.random() * ids.length)] ?? atlas.words[0].id;
            const i = layout.index.get(pick);
            if (i !== undefined) {
              engine.current?.flyTo(i);
              if (store.get().settings.sfx) void cue("fly");
            }
          }}
          aria-label={t("fly_to_lit_star")}
        >
          <Crosshair size={17} />
        </button>
        <button className="icon-btn" onClick={() => canvas.current && shareGalaxy(canvas.current, lit, layout.n, engine.current?.paper ?? false)} aria-label={t("share_my_galaxy")}>
          <Share2 size={17} />
        </button>
      </div>
      <p className="galaxy-hint">{t("galaxy_controls_hint")}</p>
    </div>
  );
}

const clampDist = (d: number) => Math.max(0.35, Math.min(4.2, d));
