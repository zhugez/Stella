"use client";
import { ArrowRight, Flame, Keyboard, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { prefetch, useAtlas, useEntry } from "../atlas/context";
import { go, openWord } from "../lib/router";
import { cue } from "../lib/sound";
import { hashSeed, viText } from "../lib/text";
import { buildSession, isDayActive, masteredCount, rememberedCount, streakOf, todayPlan } from "../store/session";
import { formatInterval, isMastered } from "../store/srs";
import { dayKey, store, useStore, type ActiveSession } from "../store/store";
import { saysNoel } from "../lib/noel";
import { useBookFailed, useBookStamps } from "../book/BookWorld";
import { Galaxy } from "../galaxy/Galaxy";
import { Highlight, Pronounce } from "../ui/EntryView";
import { Illustration } from "../ui/Illustration";
import { Postmark } from "../ui/Postmark";
import { Ring } from "../ui/Ring";
import { LOCALE, topicLabel, useLang, useT, type TranslationKey } from "../i18n";

const BRAND = `${import.meta.env.BASE_URL}brand`;

function greeting(h: number): TranslationKey {
  if (h < 5) return "greeting_night";
  if (h < 12) return "greeting_morning";
  if (h < 18) return "greeting_afternoon";
  return "greeting_evening";
}

export function Today() {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const settings = useStore((s) => s.settings);
  const t = useT();
  const lang = useLang();
  const [, setTick] = useState(0);
  // Without WebGL the painted hero takes the book's place.
  const flat = useBookFailed();
  const now = Date.now();
  const today = progress.days[dayKey()];
  const active = progress.session && !progress.session.finished ? progress.session : null;

  const learning = useMemo(() => Object.values(progress.cards).filter((c) => c.st === 1 || c.st === 3).sort((a, b) => a.due - b.due), [progress.cards]);
  const waiting = learning.filter((c) => c.due > now);
  const nextDue = Object.values(progress.cards).reduce((next, c) => (c.due > now ? Math.min(next, c.due) : next), Infinity);
  // A card that falls due changes `nextDue`, and with it the plan; so does a new day.
  const plan = useMemo(() => todayPlan(atlas, progress, settings), [atlas, progress, settings, nextDue, dayKey()]);
  const total = plan.due.length + plan.fresh.length;
  // Warm the first cards of today's journey so the session opens instantly.
  const firstIds = [...plan.due.slice(0, 4), ...plan.fresh.slice(0, 6)].join(",");
  useEffect(() => {
    const ids = firstIds.split(",").filter(Boolean);
    const t = window.setTimeout(() => void prefetch(atlas, ids), 800);
    return () => window.clearTimeout(t);
  }, [atlas, firstIds]);

  useEffect(() => {
    const timer = window.setTimeout(() => setTick((n) => n + 1), Math.max(500, Math.min(3600000, nextDue - Date.now() + 500)));
    return () => window.clearTimeout(timer);
  }, [nextDue, now]);

  const start = (opts?: { reviewOnly?: boolean; extra?: number }) => {
    if (!active) {
      const s = buildSession(atlas, progress, opts?.extra ? { ...settings, dailyNew: (today?.n ?? 0) + opts.extra } : settings, { reviewOnly: opts?.reviewOnly });
      if (!s.steps.length) return;
      store.progress((p) => ({ ...p, session: s }));
    }
    void cue("start");
    go({ page: "learn" });
  };


  const teaser = [...(active ? active.newIds : plan.fresh), ...plan.due].slice(0, 5).map((id) => atlas.byId.get(id)!).filter(Boolean);
  useBookStamps(teaser);

  const dateHeader = new Date(now).toLocaleDateString(LOCALE[lang], { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="page today">
      <section className={`journey ${flat ? "" : "is-book"} ${total === 0 && !active ? "is-clear" : ""}`}>
        {flat ? <img
          className="journey-art"
          src={`${BRAND}/hero.webp`}
          srcSet={`${BRAND}/hero-sm.webp 480w, ${BRAND}/hero-md.webp 960w, ${BRAND}/hero.webp 1200w`}
          sizes="(max-width: 759px) 100vw, 920px"
          alt=""
          fetchPriority="high"
          decoding="async"
        /> : <div className="book-stage" data-book="" />}
        <div className="journey-body">
          <header className="greet">
            <p className="eyebrow">
              {dateHeader}
              {saysNoel(new Date(now)) && <span className="noel-wish">{t("noel_wish")}</span>}
            </p>
            <h1>{t(greeting(new Date(now).getHours()))}</h1>
          </header>
          <JourneyCopy active={active} plan={plan} waiting={waiting} now={now} />
          {flat && teaser.length > 0 && (
            <div className="teaser" aria-label={t("upcoming_words_aria")}>
              {teaser.map((w, i) => (
                <Illustration key={w.id} src={atlas.img(w, "thumb")} word={w.word} topic={w.topic} className={`teaser-${i}`} />
              ))}
              <span>{t("coming_up")}</span>
            </div>
          )}
          <div className="journey-actions">
            {active || total > 0 ? (
              <button className="btn btn-primary btn-xl" onClick={() => start()}>
                {active ? t("continue_journey") : t("start_journey")} <ArrowRight size={20} />
              </button>
            ) : waiting.length > 0 ? null : (
              <button className="btn btn-primary btn-xl" onClick={() => start({ extra: 5 })}>
                {t("learn_more")} <Sparkles size={18} />
              </button>
            )}
            {!active && plan.due.length > 0 && plan.fresh.length > 0 && (
              <button className="btn btn-glass" onClick={() => start({ reviewOnly: true })}>
                {t("review_only")}
              </button>
            )}
            {!active && total === 0 && (
              <button className="btn btn-glass" onClick={() => go({ page: "practice" })}>
                <Keyboard size={18} /> {t("typing_practice")}
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="today-grid">
        <WordOfDay />

        <StreakPanel now={now} due={plan.due.length} />

        <LevelPath />
        <GalaxyPanel total={atlas.count} />
        <Topics />
      </div>
    </div>
  );
}

function StreakPanel({ now, due }: { now: number; due: number }) {
  const t = useT();
  const lang = useLang();
  const progress = useStore((s) => s.progress);
  const { dailyNew, retention } = useStore((s) => s.settings);
  const streak = streakOf(progress.days);
  const goal = dailyNew + Math.min(due, 60);
  const doneToday = progress.days[dayKey()]?.r ?? 0;
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const k = dayKey(d);
    return { k, label: d.toLocaleDateString(LOCALE[lang], { weekday: "short" }), v: progress.days[k]?.r ?? 0, on: isDayActive(progress.days[k]), today: i === 6 };
  });
  return (
    <section className="panel streak-panel">
      <div className="panel-head">
        <h3 className="eyebrow">{t("weekly_progress")}</h3>
        <span className={`streak ${streak ? "is-on" : ""}`} title={t("streak_rule")}>
          <Flame size={16} /> {t("streak_days").replace("{n}", String(streak))}
        </span>
      </div>
      <div className="streak-body">
        <Ring value={goal ? doneToday / goal : 0} size={136} stroke={11} tone="terra">
          <b>{doneToday}</b>
          <small>{t("answered")}</small>
        </Ring>
        <ol className="week">
          {week.map((d) => (
            <li key={d.k} className={`${d.on ? "is-on" : ""} ${d.today ? "is-today" : ""}`} title={t("week_day_answered").replace("{day}", d.k).replace("{n}", String(d.v))}>
              <span style={{ "--h": Math.min(1, d.v / 40) } as React.CSSProperties} />
              <small>{d.label}</small>
            </li>
          ))}
        </ol>
      </div>
      <dl className="mini-stats">
        <div title={t("remembering_hint")}>
          <dt>{t("remembering")}</dt>
          <dd>{rememberedCount(progress, now, retention).toLocaleString()}</dd>
        </div>
        <div title={t("mastered_hint")}>
          <dt>{t("mastered")}</dt>
          <dd>{masteredCount(progress).toLocaleString()}</dd>
        </div>
        <div title={t("seen_hint")}>
          <dt>{t("lit_stars")}</dt>
          <dd>{Object.keys(progress.cards).length.toLocaleString()}</dd>
        </div>
      </dl>
    </section>
  );
}

/** The state of today's journey: under way, planned, or done. */
function JourneyCopy({ active, plan, waiting, now }: { active: ActiveSession | null; plan: ReturnType<typeof todayPlan>; waiting: { due: number }[]; now: number }) {
  const t = useT();
  const { due, fresh } = plan;
  if (active)
    return (
      <>
        <p className="eyebrow eyebrow-light">{t("session_in_progress")}</p>
        <h2>
          <b>{active.steps.length - active.index}</b> {t("steps_remaining")}
        </h2>
        <p className="journey-lede">{t("progress_saved")}</p>
      </>
    );
  if (due.length + fresh.length)
    return (
      <>
        <h2>
          {due.length > 0 && <span>{t("plan_due").replace("{n}", String(due.length))}</span>}
          {fresh.length > 0 && <span>{t("plan_new").replace("{n}", String(fresh.length))}</span>}
        </h2>
        <p className="journey-lede">{t("journey_plan").replace("{n}", String(plan.minutes))}</p>
      </>
    );
  return (
    <>
      <p className="eyebrow eyebrow-light">{t("completed_today")}</p>
      <h2>{t("all_stars_lit")}</h2>
      <p className="journey-lede">{waiting.length ? t("waiting_note").replace("{n}", String(waiting.length)).replace("{time}", formatInterval(Math.max(0, waiting[0].due - now), t)) : t("rest_note")}</p>
    </>
  );
}

function GalaxyPanel({ total }: { total: number }) {
  const t = useT();
  const ids = useStore((s) => s.progress.cards);
  const learned = Object.keys(ids).length;
  const todayIds = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return Object.entries(ids)
      .filter(([, c]) => c.seen >= start.getTime())
      .map(([id]) => id);
  }, [ids]);
  return (
    <div className="galaxy-panel" onClick={() => go({ page: "atlas", view: "galaxy" })} role="link" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && go({ page: "atlas", view: "galaxy" })}>
      <Galaxy mode="mini" highlight={todayIds} />
      <div className="galaxy-panel-copy">
        <p className="eyebrow eyebrow-light">{t("galaxy_panel_title")}</p>
        <h3>
          <b>{learned.toLocaleString()}</b> {t("galaxy_panel_sub")}
        </h3>
        <p>{learned ? t("galaxy_waiting").replace("{n}", (total - learned).toLocaleString()) : t("galaxy_empty").replaceAll("{n}", total.toLocaleString())}</p>
        <span className="btn btn-glass">
          {t("enter_galaxy")} <ArrowRight size={18} />
        </span>
      </div>
    </div>
  );
}

function WordOfDay() {
  const t = useT();
  const atlas = useAtlas();
  const pick = useMemo(() => {
    const pool = atlas.words.filter((w) => w.cefr >= 2 && w.media & 1);
    const list = pool.length ? pool : atlas.words;
    return list[hashSeed(dayKey()) % list.length];
  }, [atlas]);
  const { entry } = useEntry(pick?.id);
  if (!pick) return null;
  return (
    <div className="panel wotd" onClick={() => openWord(pick.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && openWord(pick.id)} aria-label={t("word_of_day_aria").replace("{word}", pick.word)}>
      <Illustration src={atlas.img(pick)} word={pick.word} topic={pick.topic} className="wotd-art" />
      <div className="wotd-body">
        <Postmark />
        <h3 className="eyebrow">{t("today_word")}</h3>
        <p className="wotd-word" lang="en">
          {pick.word}
        </p>
        {entry && (
          <div onClick={(e) => e.stopPropagation()}>
            <Pronounce entry={entry} refw={pick} />
          </div>
        )}
        <p className="wotd-zh">{viText(pick)}</p>
        {entry?.ex[0] && (
          <p className="wotd-ex" lang="en">
            <Highlight text={entry.ex[0].en} word={entry.w} />
          </p>
        )}
      </div>
    </div>
  );
}

const LEVEL_NAMES: TranslationKey[] = ["level_beginner", "level_elementary", "level_intermediate", "level_upper_int", "level_advanced", "level_mastery"];

function LevelPath() {
  const t = useT();
  const atlas = useAtlas();
  const cards = useStore((s) => s.progress.cards);
  const start = useStore((s) => s.settings.startLevel);
  const levels = useMemo(() => {
    const out = atlas.cefr.map((name) => ({ name, total: 0, seen: 0, mastered: 0 }));
    for (const w of atlas.words) {
      const l = out[w.cefr];
      l.total++;
      const c = cards[w.id];
      if (c) {
        l.seen++;
        if (isMastered(c)) l.mastered++;
      }
    }
    return out;
  }, [atlas, cards]);
  return (
    <section className="panel path-panel">
      <div className="panel-head">
        <h3 className="eyebrow">{t("level_path")}</h3>
        <span className="legend">
          <i className="lg-seen" /> {t("seen_label")} <i className="lg-done" /> {t("mastered_label")}
        </span>
      </div>
      <ol className="route">
        <svg viewBox="0 0 1200 130" preserveAspectRatio="none" aria-hidden="true">
          <path d="M100 42C200 42 200 90 300 90S400 42 500 42 600 90 700 90 800 42 900 42 1000 90 1100 90" />
        </svg>
        {levels.map((l, i) => {
          const seen = l.seen / Math.max(1, l.total);
          const done = l.mastered / Math.max(1, l.total);
          return (
            <li key={l.name} className={`${i === start ? "is-start" : ""} ${l.seen ? "is-on" : ""}`}>
              <button onClick={() => go({ page: "atlas", level: l.name })} aria-label={`${l.name} ${t(LEVEL_NAMES[i])} ${l.seen}/${l.total}`}>
                <span className="station" style={{ "--seen": seen, "--done": done } as React.CSSProperties}>
                  <b>{l.name}</b>
                </span>
                <span className="station-name">{t(LEVEL_NAMES[i])}</span>
                <span className="station-count">
                  {l.seen}
                  <small>/{l.total}</small>
                </span>
                {i === start && <span className="station-flag">{t("start_flag")}</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Book cloths; cream lettering is readable on each. */
const CLOTH = ["#24507a", "#9c3825", "#44633e", "#855a12", "#1d3557", "#6f3f5d", "#255f60"];

function Topics() {
  const t = useT();
  const atlas = useAtlas();
  const counts = useMemo(() => {
    const c = Array.from({ length: atlas.topics.length }, () => 0);
    atlas.words.forEach((w) => c[w.topic]++);
    return c;
  }, [atlas]);
  return (
    <section className="topics-panel">
      <div className="panel-head">
        <h3 className="eyebrow">{t("topics_title")}</h3>
        <button className="link" onClick={() => go({ page: "atlas" })}>
          {t("open_atlas")}
        </button>
      </div>
      <ul className="topic-tiles">
        {atlas.topics.map(([key, name], i) => (
          <li key={key}>
            <button onClick={() => go({ page: "atlas", topic: key })} style={{ "--cloth": CLOTH[i % CLOTH.length] } as React.CSSProperties}>
              <span className="book-cover">
                <img src={`${BRAND}/topic-${key}.webp`} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
                <b>{topicLabel(t, name)}</b>
                <small>
                  {counts[i]} {t("words_count")}
                </small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
