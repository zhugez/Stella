"use client";
import { Download, Pencil, Plus, RotateCcw, Sparkles, Trash2, Upload } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { replaced, signedIn } from "../account/client";
import { useAtlas } from "../atlas/context";
import type { Atlas } from "../atlas/types";
import { topicLabel, tr, useT } from "../i18n";
import { setTheme } from "../lib/motion";
import { weakWords } from "../lib/drills";
import { go, openWord } from "../lib/router";
import { buildSession, masteredCount, MISSED_MIN, missedStats, rememberedCount, retentionStats, streakOf } from "../store/session";
import { formatInterval } from "../store/srs";
import { dayKey, exportBackup, importBackup, resetProgress, store, useStore } from "../store/store";
import { Account } from "../ui/Account";
import { DailyNew } from "../ui/DailyNew";
import { Illustration } from "../ui/Illustration";
import { editNote, openNoteSheet, removeNote } from "../ui/NoteSheet";
import { saveFile } from "../ui/share";
import { toast } from "../ui/Toast";
import { viText } from "../lib/text";

export function Me() {
  const t = useT();
  const days = useStore((s) => s.progress.days);
  return (
    <div className="page me">
      <header className="page-head">
        <div className="book-spot" data-book="" />
        <p className="eyebrow">{t("me")}</p>
        <Name />
      </header>

      <StatStrip />

      <div className="me-grid">
        <Account />

        <section className="panel">
          <h3 className="eyebrow">{t("heatmap_title")}</h3>
          <Heatmap days={days} />
          <p className="muted">{t("heatmap_note")}</p>
        </section>

        <section className="panel">
          <h3 className="eyebrow">{t("forecast_title")}</h3>
          <Forecast />
        </section>

        <MissedMost />

        <WeakWords />

        <NotesPanel />

        <DataPanel />

        <SettingsPanel />
      </div>
    </div>
  );
}

/** The learner's name as the title of the page, and the field to change it. */
function Name() {
  const t = useT();
  const name = useStore((s) => s.settings.name);
  const [naming, setNaming] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);

  const commitName = (value: string, refocus = false) => {
    store.settings({ name: value.trim() });
    setNaming(false);
    if (refocus) requestAnimationFrame(() => editButton.current?.focus());
  };

  return naming ? (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        commitName((e.currentTarget.elements[0] as HTMLInputElement).value, true);
      }}
    >
      <input
        className="display name-input"
        autoFocus
        maxLength={30}
        defaultValue={name}
        placeholder={t("me_default_name")}
        aria-label={t("your_name")}
        onBlur={(e) => commitName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
          e.currentTarget.value = name; // Losing the focus saves what the field holds.
          commitName(name, true);
        }}
      />
    </form>
  ) : (
    <h1 className="display">
      {name ? t("me_hi").replace("{name}", name) : t("me_default_name")}
      <button
        className="name-edit"
        ref={editButton}
        aria-label={t("edit_name")}
        title={t("edit_name")}
        onClick={() => setNaming(true)}
      >
        <Pencil size={16} />
      </button>
    </h1>
  );
}

const percent = ({ n, ok }: { n: number; ok: number }) => (n ? Math.round((ok / n) * 100) : null);

function StatStrip() {
  const t = useT();
  const progress = useStore((s) => s.progress);
  const goal = useStore((s) => s.settings.retention);
  const { remembered, recall, choice, minutes } = useMemo(() => {
    const now = Date.now();
    const retention = retentionStats(progress.log, now, 30);
    return {
      remembered: rememberedCount(progress, now, goal),
      recall: percent(retention.recall),
      choice: percent(retention.choice),
      minutes: Math.round(Object.values(progress.days).reduce((n, d) => n + d.t, 0) / 60),
    };
  }, [progress, goal]);
  return (
    <section className="stat-strip">
      <div title={t("streak_rule")}>
        <dt>{t("stat_streak")}</dt>
        <dd>
          {streakOf(progress.days)}
          <small>{t("stat_days")}</small>
        </dd>
      </div>
      <div title={t("seen_hint")}>
        <dt>{t("stat_lit_stars")}</dt>
        <dd>{Object.keys(progress.cards).length.toLocaleString()}</dd>
      </div>
      <div title={t("remembering_hint")}>
        <dt>{t("remembering")}</dt>
        <dd>{remembered.toLocaleString()}</dd>
      </div>
      <div title={t("mastered_hint")}>
        <dt>{t("stat_long_term")}</dt>
        <dd>{masteredCount(progress).toLocaleString()}</dd>
      </div>
      <div>
        <dt>{t("stat_retention")}</dt>
        <dd>
          {recall === null ? (
            "—"
          ) : (
            <>
              {recall}
              <small>%</small>
            </>
          )}
        </dd>
        <small className="stat-sub">
          {recall === null
            ? t("retention_none")
            : t("retention_detail")
                .replace("{r}", `${recall}%`)
                .replace("{c}", choice === null ? "—" : `${choice}%`)
                .replace("{goal}", `${Math.round(goal * 100)}%`)}
        </small>
      </div>
      <div>
        <dt>{t("time_label")}</dt>
        <dd>
          {minutes}
          <small>{t("mins")}</small>
        </dd>
      </div>
    </section>
  );
}

/** How many words fall due on each of the next seven days; today also holds what is overdue. */
function Forecast() {
  const t = useT();
  const cards = useStore((s) => s.progress.cards);
  const days = useMemo(() => {
    const due = Object.values(cards).map((c) => c.due);
    const midnight = (i: number) => new Date().setHours(24 * i, 0, 0, 0);
    return Array.from({ length: 7 }, (_, i) => {
      const [from, to] = [i && midnight(i), midnight(i + 1)];
      return due.filter((at) => at >= from && at < to).length;
    });
  }, [cards]);
  const most = Math.max(1, ...days);
  return (
    <ol className="forecast">
      {days.map((n, i) => (
        <li key={i}>
          <span style={{ height: `${(n / most) * 100}%` }} />
          <b>{n}</b>
          <small>{i === 0 ? t("today") : i === 1 ? t("forecast_tomorrow") : t("forecast_in_days").replace("{n}", String(i))}</small>
        </li>
      ))}
    </ol>
  );
}

function DataPanel() {
  const t = useT();
  const saveError = useStore((s) => s.saveError);
  const file = useRef<HTMLInputElement>(null);
  const download = () => {
    saveFile(new Blob([exportBackup()], { type: "application/json" }), `word-atlas-backup-${dayKey()}.json`);
  };
  const restore = async (f: File) => {
    if (f.size > 30 * 1024 * 1024) return toast(t("backup_too_large"), "warn");
    const text = await f.text();
    if (signedIn() && !confirm(t("sync_import_confirm"))) return;
    const r = importBackup(text);
    if (r.ok) replaced();
    toast(r.ok ? t("backup_restored").replace("{n}", String(r.cards)) : tr(r.error), r.ok ? "ok" : "warn");
  };
  return (
    <section className="panel">
      <h3 className="eyebrow">{t("data_title")}</h3>
      <p className="muted">{t("data_note")}</p>
      {saveError && <p className="warn-text">{t("data_save_failed")}</p>}
      <div className="data-actions">
        <button className="btn btn-ghost" onClick={download}>
          <Download size={18} /> {t("export_backup")}
        </button>
        <button className="btn btn-ghost" onClick={() => file.current?.click()}>
          <Upload size={18} /> {t("import_backup")}
        </button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0]).finally(() => (e.target.value = ""))} />
        <button
          className="btn btn-ghost btn-danger"
          onClick={() => {
            if (confirm(t(signedIn() ? "sync_reset_confirm" : "reset_confirm"))) {
              resetProgress();
              replaced();
              toast(t("reset_done"));
            }
          }}
        >
          <RotateCcw size={18} /> {t("reset_data")}
        </button>
      </div>
    </section>
  );
}

/** One of a few values. */
function Pick<T extends string | number>({ options, value, onPick }: { options: [T, ReactNode][]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map(([v, label]) => (
        <button key={v} className={value === v ? "is-on" : ""} onClick={() => onPick(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function SettingsPanel() {
  const t = useT();
  const atlas = useAtlas();
  const settings = useStore((s) => s.settings);
  const set = store.settings;
  return (
    <section className="panel settings">
      <h3 className="eyebrow">{t("settings_title")}</h3>
      <Field label={t("setting_daily_new")} hint={t("setting_daily_new_hint")}>
        <Pick options={[5, 10, 15, 20, 30].map((n) => [n, n])} value={settings.dailyNew} onPick={(dailyNew) => set({ dailyNew })} />
        <DailyNew value={settings.dailyNew} onPick={(dailyNew) => set({ dailyNew })} />
      </Field>
      <Field label={t("setting_start_level")} hint={t("setting_start_level_hint")}>
        <Pick options={atlas.cefr.map((l, i) => [i, l])} value={settings.startLevel} onPick={(startLevel) => set({ startLevel })} />
      </Field>
      <Field label={t("setting_retention")} hint={t("setting_retention_hint")}>
        <Pick options={[0.85, 0.9, 0.95].map((n) => [n, `${Math.round(n * 100)}%`])} value={settings.retention} onPick={(retention) => set({ retention })} />
      </Field>
      <Field label={t("setting_accent")}>
        <Pick options={[["uk", t("accent_uk_long")], ["us", t("accent_us_long")]]} value={settings.accent} onPick={(accent) => set({ accent })} />
      </Field>
      <Field label={t("setting_appearance")}>
        <Pick options={[["system", t("theme_system")], ["light", t("theme_light")], ["dark", t("theme_dark")]]} value={settings.theme} onPick={setTheme} />
      </Field>
      <Toggle label={t("setting_autoplay")} on={settings.autoplay} set={(v) => set({ autoplay: v })} />
      <Toggle label={t("setting_sfx")} on={settings.sfx} set={(v) => set({ sfx: v })} />
      <Toggle label={t("setting_splash")} on={settings.splash} set={(v) => set({ splash: v })} />
      <Toggle label={t("setting_spell")} on={settings.spell} set={(v) => set({ spell: v })} />
    </section>
  );
}

/** Start a session with just these words; an unfinished session is never replaced. */
function drill(atlas: Atlas, ids: string[]) {
  const { progress: p, settings } = store.get();
  if (p.session && !p.session.finished) return toast(tr("drill_finish_first"), "warn");
  const s = buildSession(atlas, p, settings, { ids });
  if (!s.steps.length) return toast(tr("drill_nothing"), "warn");
  store.progress((prev) => ({ ...prev, session: s }));
  go({ page: "learn" });
}

function WordRows({ rows }: { rows: { id: string; count: string }[] }) {
  const atlas = useAtlas();
  return (
    <ul>
      {rows.map(({ id, count }) => {
        const ref = atlas.byId.get(id)!;
        return (
          <li key={id}>
            <button onClick={() => openWord(id)}>
              <Illustration src={atlas.img(ref, "thumb")} word={ref.word} topic={ref.topic} />
              <span lang="en">{ref.word}</span>
              <small>{viText(ref)}</small>
              <em>{count}</em>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function MissedMost() {
  const t = useT();
  const atlas = useAtlas();
  const log = useStore((s) => s.progress.log);
  const { kinds, topics, words } = useMemo(() => missedStats(atlas, log), [atlas, log]);
  const enough = kinds.length + topics.length > 0;
  const top = words.slice(0, 8);
  const count = (x: { n: number; miss: number }) => t("missed_count").replace("{m}", String(x.miss)).replace("{n}", String(x.n));
  const rates = [
    { title: t("missed_kinds"), rows: kinds.map((x) => ({ ...x, label: t(`missed_kind_${x.key}`) })) },
    { title: t("missed_topics"), rows: topics.map((x) => ({ ...x, label: topicLabel(t, atlas.topics[x.key][1]) })) },
  ]
    .map((g) => ({ ...g, rows: g.rows.filter((x) => x.miss > 0).slice(0, 3) }))
    .filter((g) => g.rows.length);

  return (
    <section className="panel weak-words missed">
      <div className="panel-head">
        <h3 className="eyebrow">{t("missed_title")}</h3>
        <span className="muted">{t("missed_sub")}</span>
      </div>
      {!enough && <p className="muted">{t("missed_need").replace("{n}", String(MISSED_MIN))}</p>}
      {enough && !rates.length && !top.length && <p className="muted">{t("missed_none")}</p>}
      {enough &&
        rates.map((g) => (
          <div key={g.title}>
            <h4>{g.title}</h4>
            <ul className="missed-rates">
              {g.rows.map((x) => (
                <li key={x.key}>
                  {x.label}
                  <em>{count(x)}</em>
                </li>
              ))}
            </ul>
          </div>
        ))}
      {enough && top.length > 0 && (
        <>
          <h4>{t("missed_words")}</h4>
          <WordRows rows={top.map((x) => ({ id: x.key, count: count(x) }))} />
          <button className="btn btn-ghost" onClick={() => drill(atlas, top.map((x) => x.key))}>
            <Sparkles size={18} /> {t("drill_these").replace("{n}", String(top.length))}
          </button>
        </>
      )}
    </section>
  );
}

function WeakWords() {
  const t = useT();
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const ids = useMemo(() => weakWords(progress, 8).filter((id) => atlas.byId.has(id)), [progress, atlas]);

  return (
    <section className="panel weak-words">
      <div className="panel-head">
        <h3 className="eyebrow">{t("weak_title")}</h3>
        <span className="muted">{t("weak_sub")}</span>
      </div>
      {ids.length ? (
        <>
          <WordRows rows={ids.map((id) => ({ id, count: `${progress.cards[id].lapses}×` }))} />
          <button className="btn btn-ghost" onClick={() => drill(atlas, ids)}>
            <Sparkles size={18} /> {t("drill_these").replace("{n}", String(ids.length))}
          </button>
        </>
      ) : (
        <p className="muted">{t("weak_empty")}</p>
      )}
    </section>
  );
}

function NotesPanel() {
  const t = useT();
  const notes = useStore((s) => s.progress.notes);
  const cards = useStore((s) => s.progress.cards);
  return (
    <section className="panel notes-panel">
      <div className="panel-head">
        <h3 className="eyebrow">{t("notes_title")}</h3>
        <span className="muted">{notes.length}</span>
      </div>
      {notes.length ? (
        <ul>
          {[...notes]
            .sort((a, b) => b.added - a.added)
            .map((n) => {
              const card = cards[n.id];
              return (
                <li key={n.id}>
                  <button onClick={() => openWord(n.id)}>
                    <b lang="en">{n.w}</b>
                    <small lang={n.vi ? "vi" : "en"}>{`${n.pos ?? ""} ${n.vi || n.en || ""}`.trim()}</small>
                  </button>
                  <em>{card ? formatInterval(Math.max(0, card.due - Date.now()), t) : t("note_not_learned")}</em>
                  <button className="icon-btn" onClick={() => editNote(n)} aria-label={`${t("note_edit")}: ${n.w}`} title={t("note_edit")}>
                    <Pencil size={17} />
                  </button>
                  <button className="icon-btn" onClick={() => removeNote(n.id)} aria-label={`${t("note_delete")}: ${n.w}`} title={t("note_delete")}>
                    <Trash2 size={17} />
                  </button>
                </li>
              );
            })}
        </ul>
      ) : (
        <p className="muted">{t("notes_empty")}</p>
      )}
      <button className="btn btn-ghost" onClick={() => openNoteSheet({ word: "" })}>
        <Plus size={18} /> {t("note_add")}
      </button>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <div>
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  );
}

function Toggle({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="field toggle">
      <b>{label}</b>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}

function Heatmap({ days }: { days: Record<string, { r: number }> }) {
  const t = useT();
  const weeks = 20;
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - (weeks * 7 - 1) - end.getDay());
  const cells: { k: string; v: number; future: boolean }[] = [];
  const d = new Date(start);
  for (let i = 0; i < (weeks + 1) * 7; i++) {
    const k = dayKey(d);
    cells.push({ k, v: days[k]?.r ?? 0, future: d > end });
    d.setDate(d.getDate() + 1);
  }
  const lvl = (v: number) => (v === 0 ? 0 : v < 10 ? 1 : v < 25 ? 2 : v < 50 ? 3 : 4);
  return (
    <div className="heatmap" role="img" aria-label={t("study_heatmap")}>
      {cells.map((c) => (
        <span key={c.k} className={`h${c.future ? "x" : lvl(c.v)}`} title={t("day_answered").replace("{day}", c.k).replace("{n}", String(c.v))} />
      ))}
    </div>
  );
}
