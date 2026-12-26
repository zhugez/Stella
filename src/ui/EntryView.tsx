import { Bookmark, BookmarkCheck, Lightbulb, NotebookPen, Pencil, Share2, Trash2 } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import type { Entry, WordRef } from "../atlas/types";
import { useAtlas } from "../atlas/context";
import { topicLabel, useT } from "../i18n";
import { isNoteId } from "../lib/notes";
import { bareWord, sideOf, splitHighlight, splitPair, viText, type Side } from "../lib/text";
import { formatInterval, isMastered } from "../store/srs";
import { toggleBookmark, useStore, type Note } from "../store/store";
import { Illustration } from "./Illustration";
import { editNote, removeNote } from "./NoteSheet";
import { Speak } from "./Speak";
import { shareWord } from "./share";
import { closeWord, openWord } from "../lib/router";

export function Highlight({ text, word }: { text: string; word: string }) {
  const parts = splitHighlight(text, word);
  if (!parts) return <>{text}</>;
  return (
    <>
      {parts[0]}
      <mark>{parts[1]}</mark>
      {parts[2]}
    </>
  );
}

export function Pronounce({ entry, refw }: { entry: Entry; refw: WordRef | Entry }) {
  const t = useT();
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const both = entry.uk && entry.us && entry.uk !== entry.us;
  const items: ["uk" | "us", string, string][] = both
    ? [["uk", t("accent_uk"), entry.uk], ["us", t("accent_us"), entry.us]]
    : [[accent, accent === "uk" ? t("accent_uk") : t("accent_us"), entry.uk || entry.us]];
  if (!both && items[0][2] === "") return null;
  return (
    <div className="pron">
      {(accent === "us" ? [...items].reverse() : items).map(([acc, label, ipa]) => (
        <Speak
          key={acc}
          url={atlas.audio(refw, acc)}
          text={entry.w}
          accent={acc}
          size="sm"
          label={
            <>
              <em>{label}</em>
              <span className="ipa">{ipa}</span>
            </>
          }
        />
      ))}
    </div>
  );
}

function WordChips({ title, words }: { title: string; words: string[] }) {
  if (!words.length) return null;
  return (
    <div>
      <h3 className="eyebrow">{title}</h3>
      <p>
        {words.map((s) => (
          <span key={s} style={{ display: "inline-block", background: "rgba(255,255,255,0.06)", padding: "2px 8px", borderRadius: "4px", marginRight: "6px", marginBottom: "4px" }}>
            {s}
          </span>
        ))}
      </p>
    </div>
  );
}

/** The word in the language being learned, or in English where it is not known. */
const wordIn = (e: Entry, side: Side) => (side === "fr" ? e.fr_word : side === "zh" ? e.zh_word : "") || e.w;

/** A note is a page of the learner's own notebook. */
function NotePage({ note, badge, memory }: { note: Note; badge: ReactNode; memory: ReactNode }) {
  const t = useT();
  const accent = useStore((s) => s.settings.accent);
  return (
    <article className="note-page">
      <header className="note-page-head">
        <div className="note-page-label">
          <span className="book-ribbon" aria-hidden="true"><NotebookPen size={19} strokeWidth={1.7} /></span>
          <span>{t("notebook")}</span>
        </div>
        <h2 lang="en">{note.w}</h2>
        <div className="note-page-controls">
          <Speak url={null} text={note.w} accent={accent} size="sm" label={<span>{t("note_listen")}</span>} />
          {badge}
        </div>
      </header>
      {note.en && (
        <section className="note-page-meaning">
          <h3>{t("note_definition")}</h3>
          <p lang="en">{!note.vi && note.pos && <i>{note.pos} </i>}{note.en}</p>
        </section>
      )}
      {note.vi && (
        <section className="note-page-meaning">
          <h3>{t("note_meaning")}</h3>
          <p lang="vi">{note.pos && <i>{note.pos} </i>}{note.vi}</p>
        </section>
      )}
      {note.example && (
        <figure className="note-page-context">
          <figcaption>{t("note_example")}</figcaption>
          <blockquote lang="en"><Highlight text={note.example} word={note.w} /></blockquote>
        </figure>
      )}
      {(note.ctx || note.src) && (
        <figure className="note-page-context">
          <figcaption>{t("note_source")}{note.src && <> · <cite>{note.src}</cite></>}</figcaption>
          {note.ctx && <blockquote lang="en"><Highlight text={note.ctx} word={note.w} /></blockquote>}
        </figure>
      )}
      <footer className="note-page-foot">
        {memory}
        <div className="entry-actions">
          <button type="button" className="icon-btn" onClick={() => (closeWord(), editNote(note))} aria-label={t("note_edit")} title={t("note_edit")}>
            <Pencil size={19} />
          </button>
          <button type="button" className="icon-btn" onClick={() => removeNote(note.id) && closeWord()} aria-label={t("note_delete")} title={t("note_delete")}>
            <Trash2 size={19} />
          </button>
        </div>
      </footer>
    </article>
  );
}

/** The word large, then what it is on the other side of the language pair. */
function Headword({ entry, pair }: { entry: Entry; pair: string }) {
  const zh = entry.zh_word || entry.senses[0]?.zh;
  return (
    <>
      <h2 className="headword" lang="en">
        {(pair.startsWith("vi-") ? entry.vi_word || entry.senses[0]?.vi : pair === "zh-vi" ? zh : pair === "fr-vi" ? entry.fr_word : "") || entry.w}
      </h2>
      {pair.endsWith("-vi") && entry.vi_word && (
        <p className="entry-gloss" lang="vi">
          {entry.vi_word}
        </p>
      )}
      {pair !== "en-vi" && (
        <p style={{ fontSize: "1.05rem", fontWeight: 600, color: "var(--terra)", marginTop: "-6px", marginBottom: "8px" }}>
          {pair === "vi-zh" ? <>中文: <b>{zh}</b> (EN: {entry.w})</> : pair === "vi-fr" ? <>Français: <b>{wordIn(entry, "fr")}</b> (EN: {entry.w})</> : <>English: <b>{entry.w}</b></>}
        </p>
      )}
    </>
  );
}

function Senses({ entry, side }: { entry: Entry; side: Side }) {
  return (
    <ol className="senses">
      {entry.senses.map((s, i) => (
        <li key={i}>
          <span className="pos">{s.pos}</span>
          <span className="zh">
            {side === "zh" ? (
              <><b>{s.zh}</b> · <span>{s.vi || ""}</span></>
            ) : (
              <><b>{side === "fr" ? s.vi || s.en : viText(s)}</b> {s.en && <span className="en" lang="en">({s.en})</span>}</>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Examples({ entry, side }: { entry: Entry; side: Side }) {
  const t = useT();
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const urls = [atlas.audio(entry, "ex"), atlas.audio(entry, "ex2")];
  if (!entry.ex.length) return null;
  return (
    <section className="block">
      <h3 className="eyebrow">{t("examples")}</h3>
      <ul className="examples">
        {entry.ex.map((x, i) => {
          const text = x[side] || x.en;
          return (
            <li key={i}>
              {entry.ex.length > 1 && <span className={`ex-tag ${i ? "is-ielts" : ""}`}>{i ? t("example_ielts") : t("example_everyday")}</span>}
              <p className="ex-en" lang={side}>
                <Highlight text={text} word={wordIn(entry, side)} />
                <Speak url={side === "en" ? (urls[i] ?? null) : null} text={text} accent={i === 1 && urls[1] ? "us" : accent} size="sm" className="ex-speak" />
              </p>
              <p className="ex-zh">
                {viText(x)}
                {side !== "en" && x.en && <small style={{ display: "block", color: "var(--ink-4)", marginTop: "2px" }}>EN: {x.en}</small>}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Collocations({ entry, side }: { entry: Entry; side: Side }) {
  const t = useT();
  if (!entry.col.length && !entry.col_fr?.length && !entry.col_zh?.length) return null;
  const own = side === "fr" ? entry.col_fr : side === "zh" ? entry.col_zh : null;
  return (
    <section className="block">
      <h3 className="eyebrow">{t("collocations")}</h3>
      <ul className="collocations">
        {(own?.length ? own : entry.col).map((c) => {
          const { en: phrase, vi } = splitPair(c);
          return (
            <li key={c}>
              <span lang={side}>{phrase}</span>
              {vi && <small>{vi}</small>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Relations({ entry, linked }: { entry: Entry; linked: boolean }) {
  const t = useT();
  const atlas = useAtlas();
  const family = useMemo(
    () =>
      entry.fam.map((label) => {
        const w = bareWord(label);
        return { label, id: atlas.words.find((x) => x.word.toLowerCase() === w)?.id };
      }),
    [entry, atlas],
  );
  if (!family.length && !entry.syn.length && !entry.ant.length) return null;
  return (
    <section className="block relations">
      {family.length > 0 && (
        <div>
          <h3 className="eyebrow">{t("word_family")}</h3>
          <p>
            {family.map(({ label, id }) =>
              id && linked ? (
                <button key={label} className="link" onClick={() => openWord(id)}>
                  {label}
                </button>
              ) : (
                <span key={label}>{label}</span>
              ),
            )}
          </p>
        </div>
      )}
      <WordChips title={t("synonyms")} words={entry.syn} />
      <WordChips title={t("antonyms")} words={entry.ant} />
    </section>
  );
}

function EntryActions({ entry }: { entry: Entry }) {
  const t = useT();
  const atlas = useAtlas();
  const saved = useStore((s) => s.progress.bookmarks.includes(entry.id));
  const label = t(saved ? "remove_bookmark" : "save_word");
  return (
    <div className="entry-actions">
      <button className={`icon-btn ${saved ? "is-on" : ""}`} onClick={() => toggleBookmark(entry.id)} aria-pressed={saved} aria-label={label} title={label}>
        {saved ? <BookmarkCheck size={19} /> : <Bookmark size={19} />}
      </button>
      <button className="icon-btn" onClick={() => shareWord(atlas, entry)} aria-label={t("generate_share_card")} title={t("generate_share_card")}>
        <Share2 size={19} />
      </button>
    </div>
  );
}

export function EntryView({ entry, mode = "detail", eager = true }: { entry: Entry; mode?: "detail" | "intro" | "reveal"; eager?: boolean }) {
  const t = useT();
  const atlas = useAtlas();
  const ref = atlas.byId.get(entry.id);
  const card = useStore((s) => s.progress.cards[entry.id]);
  const note = useStore((s) => s.progress.notes.find((n) => n.id === entry.id));
  const accent = useStore((s) => s.settings.accent);
  const pair = useStore((s) => s.settings.langPair || "en-vi");
  const side = sideOf(pair);
  const topicIdx = atlas.topics.findIndex((tp) => tp[0] === entry.topic);
  const topic = atlas.topics[topicIdx];
  const detail = mode === "detail";
  const mastered = isMastered(card);
  const badge = card && <span className={`chip chip-status ${mastered ? "is-done" : ""}`}>{t(mastered ? "status_mastered" : "status_learning")}</span>;
  const memory = detail && card && (
    <p className="memory-note">
      {card.due <= Date.now() ? t("memory_ready") : t("memory_next").replace("{interval}", formatInterval(card.due - Date.now(), t))} · {t("memory_stability").replace("{n}", card.s < 1 ? "<1" : String(Math.round(card.s)))} · {t("memory_reviewed").replace("{n}", String(card.reps))}
    </p>
  );
  if (note && detail) return <NotePage note={note} badge={badge} memory={memory} />;

  const tip = (side === "fr" && entry.tip_fr) || (side === "zh" && entry.tip) || entry.tip_vi;
  return (
    <article className={`entry entry-${mode}`}>
      <div className="entry-art">
        <Illustration src={atlas.img(entry)} word={entry.w} topic={Math.max(0, topicIdx)} eager={eager} alt={t("illustration_alt").replace("{word}", wordIn(entry, side))} />
      </div>
      <div className="entry-body">
        <header className="entry-head">
          <div className="entry-tags">
            {note ? <span className="chip">{t("note_chip")}</span> : <span className={`chip chip-level lv-${entry.cefr}`}>{entry.cefr}</span>}
            {topic && <span className="chip">{topicLabel(t, topic[1])}</span>}
            {badge}
          </div>
          {detail && <EntryActions entry={entry} />}
        </header>
        {ref && !note && (
          <p className="specimen">
            № {String(ref.order + 1).padStart(4, "0")}
            <i />
            Stella · {pair.toUpperCase()}
          </p>
        )}
        <Headword entry={entry} pair={pair} />
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
          {isNoteId(entry.id) ? <Speak url={null} text={entry.w} accent={accent} size="sm" label={<span>{t("note_device_voice")}</span>} /> : <Pronounce entry={entry} refw={ref ?? entry} />}
          {side === "fr" && entry.fr_audio && <Speak url={entry.fr_audio} text={wordIn(entry, "fr")} accent="uk" size="sm" label="FR (Français)" />}
        </div>
        <Senses entry={entry} side={side} />
        <Examples entry={entry} side={side} />
        <Collocations entry={entry} side={side} />
        <Relations entry={entry} linked={detail} />
        {tip && (
          <aside className="tip">
            <Lightbulb size={17} strokeWidth={1.8} />
            <p>{tip}</p>
          </aside>
        )}
        {entry.note && <p className="usage-note">{t("usage_note")}: {entry.note}</p>}
        {memory}
      </div>
    </article>
  );
}
