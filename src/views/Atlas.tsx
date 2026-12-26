"use client";
import { Grid3x3, List, Search, Sparkles, X } from "lucide-react";
import { Galaxy } from "../galaxy/Galaxy";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { AtlasContext, useAtlas } from "../atlas/context";
import type { WordRef } from "../atlas/types";
import { topicLabel, useT, type TranslationKey } from "../i18n";
import { morphFrom } from "../lib/motion";
import { go, openWord, useLocation, type Route } from "../lib/router";
import { isMastered, type CardState } from "../store/srs";
import { useStore } from "../store/store";
import { Illustration } from "../ui/Illustration";
import { searchAtlas } from "../ui/Palette";
import { Speak } from "../ui/Speak";

type Status = "all" | "new" | "learning" | "mastered" | "saved";
const STATUS: [Status, TranslationKey][] = [
  ["all", "status_all"],
  ["new", "status_unlearned"],
  ["learning", "status_learning"],
  ["mastered", "status_mastered"],
  ["saved", "status_bookmarked"],
];

const STAR = { new: "", learning: "is-learning", mastered: "is-mastered" };
const starClass = (card?: CardState) => (card ? (isMastered(card) ? "is-mastered" : "is-learning") : "");

type View = "grid" | "list" | "galaxy";
const VIEWS: [View, TranslationKey, typeof List][] = [
  ["grid", "view_grid", Grid3x3],
  ["list", "view_list", List],
  ["galaxy", "view_galaxy", Sparkles],
];
function readView(): View {
  try {
    const v = localStorage.getItem("word-atlas:view");
    return isView(v) ? v : "grid";
  } catch {
    return "grid";
  }
}

/** Renders nothing until the atlas is loaded; the page shows its server HTML (ServerAtlas) meanwhile. */
export function AtlasPage() {
  return useContext(AtlasContext) ? <LiveAtlas /> : null;
}

type AtlasRoute = Extract<Route, { page: "atlas" }>;
const isView = (v: unknown): v is View => VIEWS.some(([k]) => k === v);

/** The way the words are shown: from the link, or else as it was left. */
function useView(route: AtlasRoute) {
  const [view, setView] = useState<View>(() => (isView(route.view) ? route.view : readView()));
  // Follow the URL when a link switches views while this page is already open.
  useEffect(() => {
    if (isView(route.view)) setView(route.view);
  }, [route.view]);
  useEffect(() => {
    try {
      localStorage.setItem("word-atlas:view", view);
    } catch {
      /* optional */
    }
  }, [view]);
  const choose = (v: View) => {
    setView(v);
    go({ page: "atlas", topic: route.topic, level: route.level, view: v === "grid" ? undefined : v }, null, true);
  };
  return [view, choose] as const;
}

function LiveAtlas() {
  const { route: loc } = useLocation();
  const route = loc as AtlasRoute;
  const t = useT();
  const atlas = useAtlas();
  const cards = useStore((s) => s.progress.cards);
  const bookmarks = useStore((s) => s.progress.bookmarks);
  const [q, setQ] = useState(route.q ?? "");
  const [status, setStatus] = useState<Status>("all");
  const [view, setView] = useView(route);
  const { topic, level } = route;

  const list = useMemo(() => {
    const saved = new Set(bookmarks);
    const ti = topic ? atlas.topics.findIndex((t) => t[0] === topic) : -1;
    const li = level ? atlas.cefr.indexOf(level) : -1;
    const base = q.trim() ? searchAtlas(atlas, q, 5000) : atlas.words;
    return base.filter((w) => (ti < 0 || w.topic === ti) && (li < 0 || w.cefr === li) && (status === "saved" ? saved.has(w.id) : status === "all" || starClass(cards[w.id]) === STAR[status]));
  }, [atlas, q, topic, level, status, cards, bookmarks]);

  const setFilter = (patch: Partial<AtlasRoute>) =>
    go({ page: "atlas", topic, level, view: route.view, ...patch }, null, true);

  return (
    <div className={`page atlas ${view === "galaxy" ? "is-galaxy" : ""}`}>
      <header className="atlas-head">
        {view !== "galaxy" && <div className="book-spot" data-book="" />}
        <div>
          <p className="eyebrow">{t("atlas_eyebrow").replace("{n}", atlas.count.toLocaleString())}</p>
          <h1 className="display">
            {t("atlas_title")}
          </h1>
          <p className="lede">
            {t("atlas_subtitle").replace("{examples}", atlas.examples.toLocaleString()).replace("{topics}", String(atlas.topics.length))}
          </p>
        </div>
        <label className="search">
          <Search size={19} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("search_placeholder")}
            spellCheck={false}
            autoComplete="off"
          />
          {q && (
            <button
              className="icon-btn"
              onClick={() => setQ("")}
              aria-label={t("clear_search")}
            >
              <X size={16} />
            </button>
          )}
        </label>
      </header>

      <div className="filters">
        {view !== "galaxy" && (
          <>
            <Chips label={t("level_group")} all={t("all_levels")} items={atlas.cefr.map((l) => ({ key: l, text: l, look: `lv lv-${l} ` }))} on={level} onPick={(l) => setFilter({ level: l })} />
            <Chips label={t("topic_group")} all={t("all_topics")} items={atlas.topics.map(([key, name]) => ({ key, text: topicLabel(t, name) }))} on={topic} onPick={(k) => setFilter({ topic: k })} />
          </>
        )}
        <div className="filters-row">
          {view !== "galaxy" && (
            <div className="segmented" role="group" aria-label={t("learning_status")}>
              {STATUS.map(([k, labelKey]) => (
                <button
                  key={k}
                  className={status === k ? "is-on" : ""}
                  onClick={() => setStatus(k)}
                  aria-pressed={status === k}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
          )}
          <span className="result-count">
            {view === "galaxy"
              ? t("galaxy_hint")
              : `${list.length.toLocaleString()} ${t("result_count")}`}
          </span>
          <div
            className="segmented segmented-icons"
            role="group"
            aria-label={t("view_group")}
          >
            {VIEWS.map(([v, label, Icon]) => (
              <button key={v} className={view === v ? "is-on" : ""} onClick={() => setView(v)} aria-label={t(label)} aria-pressed={view === v}>
                <Icon size={17} />
              </button>
            ))}
          </div>
        </div>
      </div>

      {view === "galaxy" ? (
        <Galaxy mode="full" focus={q.trim() ? list[0]?.id : null} />
      ) : list.length === 0 ? (
        <div className="empty">
          <img src={`${import.meta.env.BASE_URL}brand/empty.webp`} alt="" />
          <p>{t("empty_atlas")}</p>
        </div>
      ) : view === "grid" ? (
        <VirtualGrid items={list} cards={cards} />
      ) : (
        <VirtualList items={list} cards={cards} />
      )}
    </div>
  );
}

/** One filter as a row of chips; a second click takes it back. */
function Chips({ label, all, items, on, onPick }: { label: string; all: string; items: { key: string; text: string; look?: string }[]; on?: string; onPick: (key?: string) => void }) {
  return (
    <div className="chips chips-scroll" role="group" aria-label={label}>
      <button className={`chip-btn ${on ? "" : "is-on"}`} onClick={() => onPick()}>
        {all}
      </button>
      {items.map(({ key, text, look = "" }) => (
        <button key={key} className={`chip-btn ${look}${on === key ? "is-on" : ""}`} onClick={() => onPick(on === key ? undefined : key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function useWindowRange(
  container: React.RefObject<HTMLDivElement | null>,
  rowHeight: number,
  rows: number,
  overscan: number,
) {
  const [range, setRange] = useState<[number, number]>([0, 1]);
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    let raf = 0;
    let offset = 0;
    const update = () => {
      raf = 0;
      const top = offset - window.scrollY;
      const first = Math.max(0, Math.floor(-top / rowHeight) - overscan);
      const last = Math.min(
        rows,
        Math.ceil((window.innerHeight - top) / rowHeight) + overscan,
      );
      setRange((r) => (r[0] === first && r[1] === last ? r : [first, last]));
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    // ResizeObserver runs after layout; scrolling only reads the cached offset.
    const ro = new ResizeObserver(() => {
      offset = el.getBoundingClientRect().top + window.scrollY;
      update();
    });
    ro.observe(el);
    ro.observe(document.body);
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [container, rowHeight, rows, overscan]);
  return range;
}

function useWidth(ref: React.RefObject<HTMLDivElement | null>) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

function VirtualGrid({
  items,
  cards,
}: {
  items: WordRef[];
  cards: Record<string, CardState>;
}) {
  const atlas = useAtlas();
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const gap = width < 560 ? 10 : 16;
  const cols = Math.max(
    2,
    Math.floor((width + gap) / ((width < 560 ? 150 : 188) + gap)),
  );
  const cell = (width - gap * (cols - 1)) / cols;
  const rowH = cell + (width < 560 ? 62 : 74) + gap;
  const rows = Math.ceil(items.length / cols);
  const [a, b] = useWindowRange(box, rowH, rows, 2);
  const visible: React.ReactNode[] = [];
  if (width > 0)
    for (let r = a; r < b; r++)
      for (let c = 0; c < cols; c++) {
        const w = items[r * cols + c];
        if (!w) break;
        visible.push(
          <button
            key={w.id}
            className={`tile ${starClass(cards[w.id])}`}
            style={{
              // Not a transform: the scroll timeline that stands the stamp up ignores those.
              left: c * (cell + gap),
              top: r * rowH,
              width: cell,
              height: rowH - gap,
            }}
            onClick={(e) => morphFrom(e.currentTarget.querySelector<HTMLElement>(".illo"), () => openWord(w.id))}
          >
            <span className="tile-in">
            <Illustration
              src={atlas.img(w, "thumb")}
              word={w.word}
              topic={w.topic}
              srcSet={atlas.kind === "open" ? `${atlas.img(w, "thumb")} 200w, ${atlas.img(w)} 512w` : undefined}
              sizes={`${Math.max(1, cell - (window.innerWidth <= 559 ? 12 : 16))}px`}
              eager={r === 0}
            />
            <span className="tile-no">
              № {String(w.order + 1).padStart(4, "0")}
            </span>
            <span className="tile-text">
              <span className="tile-word" lang="en">
                {w.word}
              </span>
              <span className={`tile-lv lv-${atlas.cefr[w.cefr]}`}>
                {atlas.cefr[w.cefr]}
              </span>
              <span className="tile-zh">{w.zh}</span>
            </span>
            </span>
          </button>,
        );
      }
  return (
    <div ref={box} className="vgrid" style={{ height: rows * rowH }}>
      {visible}
    </div>
  );
}

function VirtualList({
  items,
  cards,
}: {
  items: WordRef[];
  cards: Record<string, CardState>;
}) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const box = useRef<HTMLDivElement>(null);
  const rowH = 68;
  const [a, b] = useWindowRange(box, rowH, items.length, 8);
  return (
    <div ref={box} className="vlist" style={{ height: items.length * rowH }}>
      {items.slice(a, b).map((w, i) => {
        return (
          <div
            key={w.id}
            className="row"
            style={{ transform: `translateY(${(a + i) * rowH}px)` }}
            onClick={() => openWord(w.id)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && openWord(w.id)}
          >
            <Illustration
              src={atlas.img(w, "thumb")}
              word={w.word}
              topic={w.topic}
              className="row-art"
            />
            <span className="row-word" lang="en">
              {w.word}
            </span>
            <span className="row-ipa ipa">{w.ipa}</span>
            <span className="row-zh">{w.zh}</span>
            <span
              className={`row-dot ${starClass(cards[w.id])}`}
            />
            <Speak
              url={atlas.audio(w, accent)}
              text={w.word}
              accent={accent}
              size="sm"
            />
          </div>
        );
      })}
    </div>
  );
}
