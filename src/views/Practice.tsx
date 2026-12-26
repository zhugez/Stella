"use client";
import { ArrowRight, Check, RotateCcw, Square, Volume2, X } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { prefetch, useAtlas } from "../atlas/context";
import type { Entry } from "../atlas/types";
import { cheer, useLessonScene } from "../book/BookWorld";
import { clozeTarget, collocationQuestion, familyQuestion, gapCorrect, listeningGaps, paraphraseQuestion, parseFamily, sentenceCheck, type FamilyMember, type ListeningGaps, type Pos, type SentenceCheck } from "../lib/drills";
import { hasDeviceVoice, play, stopAudio } from "../lib/audio";
import { useT, type TranslationKey } from "../i18n";
import { cue } from "../lib/sound";
import { isNoteId } from "../lib/notes";
import { gap, hashSeed, ipaOf, shuffle, type Side, sideOf, splitPair, viText } from "../lib/text";
import { correctCharacterCount, hidesAnswer, isComplete, maskChar, same, typingDelta, typingMetrics } from "../lib/typing";
import { store, useStore } from "../store/store";
import { AmbiencePicker } from "../ui/Ambience";
import { Highlight } from "../ui/EntryView";
import { Illustration } from "../ui/Illustration";
import { Options } from "../ui/Options";
import { Speak } from "../ui/Speak";
import { toast } from "../ui/Toast";
import { useKeys } from "../ui/useKeys";

type ChoiceMode = "collocation" | "paraphrase" | "family";
type Mode = "word" | "sentence" | "dictation" | "cloze" | "listening" | "write" | ChoiceMode;
type Source = "recent" | "mistakes" | "saved" | "path";
type TypeMode = Exclude<Mode, ChoiceMode | "listening" | "write">;

const BASE = import.meta.env.BASE_URL + "atlas/img/";
/** Mode, name, description, and the atlas word whose picture is on its ticket. */
const MODES: [Mode, TranslationKey, TranslationKey, string][] = [
  ["word", "mode_word", "mode_word_desc", "word"],
  ["dictation", "mode_dictation", "mode_dictation_desc", "dictate"],
  ["cloze", "mode_cloze", "mode_cloze_desc", "blank"],
  ["listening", "listening_mode", "listening_mode_desc", "radio"],
  ["collocation", "mode_collocation", "mode_collocation_desc", "puzzle"],
  ["paraphrase", "mode_paraphrase", "mode_paraphrase_desc", "similar"],
  ["family", "mode_family", "mode_family_desc", "root"],
  ["write", "mode_write", "mode_write_desc", "handwriting"],
  ["sentence", "mode_sentence", "mode_sentence_desc", "typewriter"],
];
/** Modes that grade nothing by typing speed: the side panel shows the pool size and a note instead of WPM. */
const NOTES: Partial<Record<Mode, TranslationKey>> = {
  collocation: "collocation_note",
  paraphrase: "paraphrase_note",
  family: "family_note",
  write: "write_note",
  listening: "listening_note",
};
const SOURCES: [Source, TranslationKey][] = [
  ["recent", "pool_recent"],
  ["mistakes", "pool_mistakes"],
  ["saved", "pool_saved"],
  ["path", "pool_path"],
];

const hasExample = (e: Entry) => e.ex.length > 0;
/** The words each mode can ask about; the others need an example sentence and no more. */
const USABLE: Partial<Record<Mode, (e: Entry) => boolean>> = {
  word: () => true,
  family: (e) => parseFamily(e).length > 0,
  collocation: (e) => hasExample(e) && e.col.length > 0,
  paraphrase: (e) => hasExample(e) && e.syn.length + e.ant.length > 0,
  cloze: (e) => hasExample(e) && !!clozeTarget(e),
};

export function Practice() {
  const t = useT();
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const startLevel = useStore((s) => s.settings.startLevel);
  const [mode, setMode] = useState<Mode>("word");
  const [source, setSource] = useState<Source>(() => (Object.keys(progress.cards).length ? "recent" : "path"));
  const [round, setRound] = useState<{ entries: Entry[]; key: number } | null>(null);

  useLessonScene(!!round);

  const pool = useMemo(() => {
    const learned = Object.entries(progress.cards)
      .sort((a, b) => (b[1].last ?? 0) - (a[1].last ?? 0))
      .map(([id]) => id);
    const ids =
      source === "recent" ? learned : source === "mistakes" ? progress.mistakes : source === "saved" ? progress.bookmarks : atlas.words.filter((w) => w.cefr >= startLevel).slice(0, 400).map((w) => w.id);
    return ids.filter((id) => atlas.byId.has(id));
  }, [atlas, progress.cards, progress.mistakes, progress.bookmarks, source, startLevel]);

  const start = async () => {
    const ids = shuffle(source === "recent" ? pool.slice(0, 60) : pool, hashSeed(String(Date.now()))).slice(0, 10);
    const entries = (await prefetch(atlas, ids)).filter((e): e is Entry => !!e && (USABLE[mode] ?? hasExample)(e));
    if (entries.length) setRound({ entries, key: Date.now() });
    else toast(t("no_questions_note"), "warn");
  };

  if (round) {
    const props = { entries: round.entries, onExit: () => setRound(null), onAgain: start };
    if (mode === "collocation" || mode === "paraphrase" || mode === "family") return <ChoiceRound key={round.key} mode={mode} {...props} />;
    if (mode === "listening") return <ListeningRound key={round.key} {...props} />;
    if (mode === "write") return <WriteRound key={round.key} {...props} />;
    return <TypingRound key={round.key} mode={mode} {...props} />;
  }

  return (
    <div className="page practice">
      <header className="page-head">
        <div className="book-spot" data-book="" />
        <p className="eyebrow">{t("practice_title")}</p>
        <h1 className="display">{t("practice_subtitle")}</h1>
        <p className="lede">{t("practice_lede")}</p>
      </header>
      <div className="practice-grid">
        <section className="panel">
          <h3 className="eyebrow">{t("practice_mode")}</h3>
          <div className="mode-cards">
            {MODES.map(([k, name, desc, art]) => (
              <button key={k} className={`mode-card ${mode === k ? "is-on" : ""}`} onClick={() => setMode(k)} aria-pressed={mode === k}>
                <span className="ticket">
                  <img src={BASE + art + ".webp"} alt="" loading="lazy" />
                  <b>{t(name)}</b>
                  <small>{t(desc)}</small>
                </span>
                {mode === k && <Check size={18} strokeWidth={3} />}
              </button>
            ))}
          </div>
          <h3 className="eyebrow">{t("word_source")}</h3>
          <div className="segmented segmented-wide">
            {SOURCES.map(([k, label]) => (
              <button key={k} className={source === k ? "is-on" : ""} onClick={() => setSource(k)} aria-pressed={source === k}>
                {t(label)}
              </button>
            ))}
          </div>
          <p className="muted">
            {pool.length
              ? source === "path"
                ? t("pool_path_note")
                : t("pool_available").replace("{n}", String(pool.length))
              : t("pool_empty")}
          </p>
          <button className="btn btn-primary btn-xl" onClick={start} disabled={!pool.length}>
            {t("start_round")}
          </button>
        </section>
        <PracticeSide mode={mode} words={pool.length} />
      </div>
    </div>
  );
}

/** The picture and figures beside the modes. */
function PracticeSide({ mode, words }: { mode: Mode; words: number }) {
  const t = useT();
  const typing = useStore((s) => s.progress.typing);
  const note = NOTES[mode];
  const best = Math.max(0, ...typing.filter((r) => r.mode === mode).map((r) => r.wpm));
  return (
    <section className="panel practice-side">
      <img src={`${import.meta.env.BASE_URL}brand/${mode === "dictation" || mode === "listening" ? "listen" : "typing"}.webp`} alt="" />
      <dl className="mini-stats">
        <div>
          <dt>{note ? t("pool_words") : t("best_speed")}</dt>
          <dd>
            {note ? words : best}
            {!note && <small>WPM</small>}
          </dd>
        </div>
        {!note && (
          <div>
            <dt>{t("completed_rounds")}</dt>
            <dd>{typing.length}</dd>
          </div>
        )}
      </dl>
      <p className="muted">{note ? t(note) : t("wpm_note")}</p>
    </section>
  );
}

type RoundProps = { entries: Entry[]; onExit: () => void; onAgain: () => void };

/** The bar above a round: the way out, how far along it is, and the score. */
function RoundTop({ done, tools, onExit, children }: { done: number; tools?: ReactNode; onExit: () => void; children: ReactNode }) {
  const t = useT();
  return (
    <header className="typing-top">
      <button className="btn btn-ghost" onClick={onExit}>
        {t("exit")}
      </button>
      {tools}
      <div className="learn-progress">
        <span style={{ transform: `scaleX(${Math.max(0.01, done)})` }} />
      </div>
      <span className="typing-meter">{children}</span>
    </header>
  );
}

function RoundEnd({ label, score, lede, onExit, onAgain }: { label: string; score?: ReactNode; lede: string; onExit: () => void; onAgain?: () => void }) {
  const t = useT();
  return (
    <div className="page practice">
      <section className="panel typing-done">
        <p className="eyebrow">{label}</p>
        {score && <h1 className="display">{score}</h1>}
        <p className="lede">{lede}</p>
        <div className="summary-actions">
          <button className="btn btn-ghost" onClick={onExit}>
            {t("back")}
          </button>
          {onAgain && (
            <button className="btn btn-primary btn-xl" onClick={onAgain} autoFocus>
              <RotateCcw size={18} /> {t("practice_again")}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

/** Ctrl+Space plays the sentence again without leaving the keyboard. */
function useReplayKey(replay: () => void, on = true) {
  const latest = useRef(replay);
  latest.current = replay;
  useEffect(() => {
    if (!on) return;
    const onKey = (ev: KeyboardEvent) => {
      if (!ev.ctrlKey || ev.key !== " " || ev.repeat) return;
      ev.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on]);
}

/** What the text to type means, in the languages of the pair. */
function meaningOf(e: Entry, mode: TypeMode, side: Side) {
  const text = mode === "word" ? e.senses[0] : e.ex[0];
  if (mode === "word" && isNoteId(e.id)) return viText(text) || text.en;
  const vi = text.vi || "";
  if (side === "zh") return `${(mode === "word" && e.zh_word) || text.zh} · ${vi}`;
  if (mode !== "word") return viText(text);
  return side === "fr" ? `${e.fr_word || ""} · ${vi}` : e.vi_word || viText(text);
}

/** The text to type, each character marked once it is typed. */
function TypedText({ target, value, masked, word }: { target: string; value: string; masked: boolean; word: boolean }) {
  const typed = Array.from(value);
  return (
    <p className={`typing-text ${word ? "is-word" : ""}`} lang="en" aria-hidden="true">
      {Array.from(target).map((ch, k) => {
        const tc = typed[k];
        const waiting = tc === undefined;
        const cls = waiting ? (k === typed.length ? "is-caret" : "") : same(tc, ch) ? "is-ok" : "is-bad";
        return (
          <span key={k} className={cls}>
            {waiting && masked ? maskChar(ch) : ch}
          </span>
        );
      })}
    </p>
  );
}

function TypingRound({ mode, entries, onExit, onAgain }: RoundProps & { mode: TypeMode }) {
  const t = useT();
  const atlas = useAtlas();
  const settings = useStore((s) => s.settings);
  const [i, setI] = useState(0);
  const [value, setValue] = useState("");
  const [revealed, setRevealed] = useState(false);
  // Running totals live in a ref so every keystroke is counted exactly once.
  const totalsRef = useRef({ typed: 0, correct: 0, accepted: 0, ms: 0 });
  const [totals, setTotals] = useState(totalsRef.current);
  const [done, setDone] = useState(false);
  const started = useRef<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const e = entries[i];
  const target = mode === "cloze" ? (clozeTarget(e) ?? e.w) : mode === "word" ? e.w.split("/")[0] : e.ex[0].en;

  const heard = mode === "dictation" || mode === "cloze";
  const listen = () => play(atlas.audio(e, "ex"), e.ex[0].en, settings.accent);
  const masked = hidesAnswer(mode) && !revealed;

  useEffect(() => {
    setValue("");
    setRevealed(false);
    started.current = null;
    input.current?.focus();
    if (heard) void listen();
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stopAudio(), []);

  useReplayKey(listen, heard);

  const onChange = (next: string) => {
    // A key pressed while the next word is on its way must not finish this one again.
    if (done || isComplete(value, target)) return;
    if (started.current === null && next) started.current = performance.now();
    const d = typingDelta(value, next, target);
    if (d.total > 0) void cue("key");
    const cur = totalsRef.current;
    totalsRef.current = { ...cur, typed: cur.typed + d.total, correct: cur.correct + d.correct };
    setTotals(totalsRef.current);
    setValue(next);
    if (isComplete(next, target)) finishItem(next);
  };

  const finishItem = (final: string) => {
    const ms = started.current ? performance.now() - started.current : 0;
    const accepted = correctCharacterCount(final, target);
    cheer();
    void cue("correct");
    const cur = totalsRef.current;
    const nt = { ...cur, accepted: cur.accepted + accepted, ms: cur.ms + ms };
    totalsRef.current = nt;
    setTotals(nt);
    if (i + 1 >= entries.length) {
      setDone(true);
      const m = typingMetrics(nt.correct, nt.typed, nt.accepted, nt.ms);
      store.progress((p) => ({ ...p, typing: [...p.typing, { at: Date.now(), mode, items: entries.length, wpm: m.wpm, accuracy: m.accuracy }].slice(-500) }));
    } else window.setTimeout(() => setI(i + 1), 260);
  };

  const m = typingMetrics(totals.correct, totals.typed, totals.accepted, totals.ms);

  if (done)
    return (
      <RoundEnd label={t("round_complete")} score={<>{m.wpm} <small>WPM</small></>} lede={t("round_accuracy").replace("{acc}", String(m.accuracy)).replace("{n}", String(entries.length))} onExit={onExit} onAgain={onAgain} />
    );

  const meaning = meaningOf(e, mode, sideOf(settings.langPair));

  return (
    <div className="page practice typing">
      <RoundTop done={i / entries.length} tools={<AmbiencePicker />} onExit={onExit}>
        <b>{m.wpm}</b> WPM · <b>{m.accuracy}%</b>
      </RoundTop>
      <section className="typing-stage" onClick={() => input.current?.focus()}>
        {mode === "word" && (
          <div className="typing-cue">
            <Illustration src={atlas.img(e)} word={masked ? "" : e.w} topic={0} eager />
            <p>
              <span className="pos">{e.senses[0].pos}</span> {meaning}
            </p>
          </div>
        )}
        {mode !== "word" && (
          <p className="typing-zh">
            {heard && (
              <button className="link" onClick={listen}>
                {t("listen_again")}
              </button>
            )}
            {mode === "cloze" ? <ClozeSentence entry={e} /> : meaning}
          </p>
        )}
        <TypedText target={target} value={value} masked={masked} word={mode === "word" || mode === "cloze"} />
        <input
          ref={input}
          className="typing-input"
          value={value}
          onChange={(ev) => onChange(ev.target.value)}
          autoFocus
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          aria-label={t("type_here")}
        />
        <div className="typing-bottom">
          <p className="muted typing-help">
            {t(heard ? `typing_help_${mode}` : "typing_help_default")} {t("typing_item").replace("{i}", String(i + 1)).replace("{n}", String(entries.length))}
          </p>
          {masked && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevealed(true)}>
              {t("show_answer")}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function ClozeSentence({ entry }: { entry: Entry }) {
  const g = gap(entry.ex[0].en, entry.w);
  if (!g) return <span lang="en">{entry.ex[0].en}</span>;
  return (
    <span className="cloze" lang="en">
      {g.before}
      <span className="blank">{"＿".repeat(Math.min(7, Math.max(3, g.hidden.length)))}</span>
      {g.after}
    </span>
  );
}

type Question = { entry: Entry; answer: string; options: string[] } & (
  | { mode: "collocation"; full: string; gloss: string }
  | { mode: "paraphrase"; kind: "syn" | "ant"; sentence: [string, string, string]; all: string[] }
  | { mode: "family"; pos: Pos; family: FamilyMember[] }
);

const POS_KEY: Record<Pos, TranslationKey> = { n: "pos_n", v: "pos_v", adj: "pos_adj", adv: "pos_adv" };
const CHOICE_COPY: Record<ChoiceMode, { done: TranslationKey; none: TranslationKey; noneNote: TranslationKey }> = {
  collocation: { done: "collocation_done", none: "no_collocations", noneNote: "no_collocations_note" },
  paraphrase: { done: "paraphrase_done", none: "no_questions", noneNote: "no_questions_note" },
  family: { done: "family_done", none: "no_questions", noneNote: "no_questions_note" },
};

function buildQuestions(mode: ChoiceMode, entries: Entry[]): Question[] {
  return entries.flatMap((entry): Question[] => {
    const seed = hashSeed(entry.id);
    if (mode === "collocation") {
      const q = collocationQuestion(entry, entries, seed);
      return q ? [{ entry, mode, ...q }] : [];
    }
    if (mode === "paraphrase") {
      const q = paraphraseQuestion(entry, entries, seed);
      return q ? [{ entry, mode, ...q }] : [];
    }
    const q = familyQuestion(entry, entries, seed);
    return q ? [{ entry, mode, ...q }] : [];
  });
}

function ChoicePrompt({ q, gloss }: { q: Question; gloss?: string }) {
  const t = useT();
  const { w } = q.entry;
  if (q.mode === "paraphrase")
    return (
      <p className="paraphrase-sentence" lang="en">
        {q.sentence[0]}
        <mark>{q.sentence[1]}</mark>
        {q.sentence[2]}
      </p>
    );
  if (q.mode === "family") return <p className="paraphrase-sentence">{t("family_question").replace("{pos}", t(POS_KEY[q.pos])).split("{word}").flatMap((part, k) => (k ? [<b key={k} lang="en">{w}</b>, part] : [part]))}</p>;
  return (
    <>
      <h2 className="headword" lang="en">
        {w}
      </h2>
      {gloss && <p className="muted">{gloss}</p>}
    </>
  );
}

/** The whole answer: the full phrase, every synonym, or the family. */
function answerOf(q: Question) {
  if (q.mode === "collocation") return q.full;
  if (q.mode === "paraphrase") return q.all.join(", ");
  return [`${q.entry.w} (${q.entry.senses[0]?.pos ?? ""})`, ...q.family.map((m) => `${m.word} (${m.pos}.)`)].join(" · ");
}

function ChoiceRound({ mode, entries, onExit, onAgain }: RoundProps & { mode: ChoiceMode }) {
  const t = useT();
  const questions = useMemo(() => buildQuestions(mode, entries), [mode, entries]);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const q: Question | undefined = questions[i];

  const pick = (option: string) => {
    if (picked || !q) return;
    setPicked(option);
    void cue(option === q.answer ? "correct" : "wrong");
    if (option !== q.answer) return;
    cheer();
    setScore((n) => n + 1);
  };
  const next = () => {
    if (i + 1 >= questions.length) setDone(true);
    else {
      setI(i + 1);
      setPicked(null);
    }
  };

  useKeys(picked ? { Enter: next } : Object.fromEntries((q?.options ?? []).map((o, n) => [String(n + 1), () => pick(o)])));

  if (done)
    return (
      <RoundEnd label={t("round_complete")} score={<>{score} <small>/ {questions.length}</small></>} lede={t(CHOICE_COPY[mode].done)} onExit={onExit} onAgain={onAgain} />
    );

  if (!q)
    return (
      <RoundEnd label={t(CHOICE_COPY[mode].none)} lede={t(CHOICE_COPY[mode].noneNote)} onExit={onExit} />
    );

  const entryGloss = q.entry.vi_word || viText(q.entry.senses[0] ?? {});
  const gloss = q.mode === "collocation" ? q.gloss : entryGloss;

  return (
    <div className="page practice typing">
      <RoundTop done={i / questions.length} onExit={onExit}>
        <b>{score}</b> / {questions.length}
      </RoundTop>
      <section className="typing-stage">
        <p className="stage-label">
          <span className="dot dot-review" />{" "}
          {t(q.mode === "collocation" ? "collocation_question" : q.mode === "paraphrase" ? (q.kind === "syn" ? "paraphrase_question_syn" : "paraphrase_question_ant") : "mode_family")}
        </p>
        <div className="collocation-prompt">
          <ChoicePrompt q={q} gloss={entryGloss} />
        </div>
        <Options items={q.options.map((o) => ({ id: o, label: o }))} answer={q.answer} picked={picked} lang="en" className="options-en" onPick={pick} />
        {picked && (
          <p className="collocation-reveal" lang="en">
            <b>{answerOf(q)}</b> {gloss && <span>— {gloss}</span>}
          </p>
        )}
        {picked && (
          <div className="collocation-next">
            <button className="btn btn-primary btn-xl" onClick={next} autoFocus>
              {i + 1 >= questions.length ? t("see_result") : t("continue_label")} <ArrowRight size={20} />
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

const REASON_KEY: Record<SentenceCheck["reason"], TranslationKey> = {
  ok: "write_ok",
  short: "write_reason_short",
  missing: "write_reason_missing",
  copied: "write_reason_copied",
};

function WriteRound({ entries, onExit, onAgain }: RoundProps) {
  const t = useT();
  const atlas = useAtlas();
  const settings = useStore((s) => s.settings);
  const [i, setI] = useState(0);
  const [value, setValue] = useState("");
  const [check, setCheck] = useState<SentenceCheck | null>(null);
  const [good, setGood] = useState(0);
  const [done, setDone] = useState(false);
  const e = entries[i];

  const next = (isGood: boolean) => {
    if (isGood) setGood((n) => n + 1);
    if (i + 1 >= entries.length) setDone(true);
    else {
      setI(i + 1);
      setValue("");
      setCheck(null);
    }
  };

  if (done)
    return (
      <RoundEnd label={t("round_complete")} score={<>{good} <small>/ {entries.length}</small></>} lede={t("write_done").replace("{n}", String(good)).replace("{m}", String(entries.length))} onExit={onExit} onAgain={onAgain} />
    );

  const gloss = e.vi_word || e.senses[0]?.vi || "";
  const cols = e.col.map((c) => splitPair(c).en).filter(Boolean);
  const accepted = check?.ok === true;

  return (
    <div className="page practice typing">
      <RoundTop done={i / entries.length} onExit={onExit}>
        <b>{good}</b> / {entries.length}
      </RoundTop>
      <section className="typing-stage write-stage">
        <p className="stage-label">
          <span className="dot dot-review" /> {t("write_prompt")}
        </p>
        <div className="collocation-prompt">
          <h2 className="headword" lang="en">
            {e.w}
          </h2>
          {gloss && <p className="muted">{gloss}</p>}
          <Speak url={atlas.audio(e, settings.accent)} text={e.w} accent={settings.accent} label={<span className="ipa">{ipaOf(e, settings.accent)}</span>} />
          {!accepted && cols.length > 0 && (
            <p className="muted" lang="en">
              {t("write_hint")} {cols.slice(0, 2).join(" · ")}
            </p>
          )}
        </div>
        <textarea
          key={i}
          className="write-input"
          rows={3}
          value={value}
          readOnly={accepted}
          onChange={(ev) => {
            setValue(ev.target.value);
            setCheck(null);
          }}
          autoFocus
          lang="en"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label={t("write_placeholder")}
          placeholder={t("write_placeholder")}
        />
        {check && <p className={check.ok ? "write-ok" : "write-reason"} role="alert">{t(REASON_KEY[check.reason])}</p>}
        {!accepted && (
          <button className="btn btn-primary btn-xl" onClick={() => setCheck(sentenceCheck(value, e))} disabled={!value.trim()}>
            {t("write_check")}
          </button>
        )}
        {accepted && (
          <>
            <div className="write-models" lang="en">
              <p className="muted">{t("write_models")}</p>
              {e.ex.slice(0, 2).map((x) => (
                <p key={x.en}>
                  <Highlight text={x.en} word={e.w} />
                </p>
              ))}
              {cols.length > 0 && <p className="muted">{cols.join(" · ")}</p>}
            </div>
            <div className="summary-actions">
              <button className="btn btn-ghost" onClick={() => next(false)}>
                {t("write_self_unsure")}
              </button>
              <button className="btn btn-primary btn-xl" onClick={() => next(true)} autoFocus>
                {t("write_self_good")}
              </button>
            </div>
          </>
        )}
        <p className="muted typing-help">
          {t("write_note")} {t("typing_item").replace("{i}", String(i + 1)).replace("{n}", String(entries.length))}
        </p>
      </section>
    </div>
  );
}

const SPEEDS = [0.75, 1, 1.25];

function ListeningRound({ entries, onExit, onAgain }: RoundProps) {
  const t = useT();
  const questions = useMemo(
    () =>
      entries.flatMap((entry) => {
        const gaps = listeningGaps(entry, hashSeed(entry.id));
        return gaps ? [{ entry, gaps }] : [];
      }),
    [entries],
  );
  const [i, setI] = useState(0);
  const [rate, setRate] = useState(1);
  // Only checked sentences count: one that could not be played is skipped, not marked wrong.
  const [score, setScore] = useState({ right: 0, total: 0 });
  const q = questions[i];

  if (!q)
    return (
      <RoundEnd
        label={t(questions.length ? "round_complete" : "no_questions")}
        score={score.total > 0 && <>{score.right} <small>/ {score.total}</small></>}
        lede={t(!questions.length ? "no_questions_note" : score.total ? "listening_done" : "listening_none_checked")}
        onExit={onExit}
        onAgain={questions.length ? onAgain : undefined}
      />
    );

  return (
    <div className="page practice typing">
      <RoundTop done={i / questions.length} onExit={onExit}>
        <b>{score.right}</b> / {score.total}
      </RoundTop>
      <ListeningItem
        key={i}
        entry={q.entry}
        gaps={q.gaps}
        rate={rate}
        onRate={setRate}
        onCheck={(right) => setScore((s) => ({ right: s.right + right, total: s.total + q.gaps.answers.length }))}
        onNext={() => setI(i + 1)}
        last={i + 1 === questions.length}
        place={t("typing_item").replace("{i}", String(i + 1)).replace("{n}", String(questions.length))}
      />
    </div>
  );
}

function ListeningForm({ gaps, values, onChange, onSubmit }: { gaps: ListeningGaps; values: string[]; onChange: (values: string[]) => void; onSubmit: () => void }) {
  const t = useT();
  return (
    <form
      className="listening-form"
      onSubmit={(ev) => {
        ev.preventDefault();
        onSubmit();
      }}
    >
      <p className="paraphrase-sentence listening-sentence">
        {gaps.text.map((part, k) => (
          <Fragment key={k}>
            <span lang="en">{part}</span>
            {k < values.length && (
              <input
                className="listening-blank"
                value={values[k]}
                onChange={(ev) => onChange(values.map((v, n) => (n === k ? ev.target.value : v)))}
                onKeyDown={(ev) => {
                  if (ev.key !== "Enter" || ev.nativeEvent.isComposing) return;
                  // Enter goes to the next empty blank; with none left it submits the form.
                  const next = values.findIndex((v, n) => n > k && !v.trim());
                  if (next < 0) return;
                  ev.preventDefault();
                  ev.currentTarget.form?.querySelectorAll("input")[next].focus();
                }}
                placeholder={String(k + 1)}
                aria-label={t("listening_blank").replace("{i}", String(k + 1)).replace("{n}", String(values.length))}
                autoFocus={k === 0}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
              />
            )}
          </Fragment>
        ))}
      </p>
      <button className="btn btn-primary btn-xl">{t("write_check")}</button>
    </form>
  );
}

function ListeningResult({ entry, gaps, values, results }: { entry: Entry; gaps: ListeningGaps; values: string[]; results: boolean[] }) {
  const t = useT();
  return (
    <>
      <p className="write-ok" role="alert">
        {t("listening_score").replace("{n}", String(results.filter(Boolean).length)).replace("{m}", String(results.length))}
      </p>
      <p className="paraphrase-sentence listening-sentence" lang="en">
        {gaps.text.map((part, k) => (
          <Fragment key={k}>
            {part}
            {k < results.length && (
              <>
                {!results[k] && values[k].trim() && <><del>{values[k].trim()}</del> </>}
                <mark className={results[k] ? "is-right" : "is-wrong"}>
                  {results[k] ? <Check size={18} role="img" aria-label={t("listening_right")} /> : <X size={18} role="img" aria-label={t("listening_wrong")} />}
                  {gaps.answers[k]}
                </mark>
              </>
            )}
          </Fragment>
        ))}
      </p>
      {entry.ex[1].vi && (
        <p className="muted" lang="vi">
          {entry.ex[1].vi}
        </p>
      )}
    </>
  );
}

/** One sentence. Until it is checked, nothing rendered here may contain or hint at an answer, labels and attributes included. */
function ListeningItem({ entry, gaps, rate, onRate, onCheck, onNext, last, place }: { entry: Entry; gaps: ListeningGaps; rate: number; onRate: (rate: number) => void; onCheck: (right: number) => void; onNext: () => void; last: boolean; place: string }) {
  const t = useT();
  const atlas = useAtlas();
  const settings = useStore((s) => s.settings);
  const url = atlas.audio(entry, "ex2");
  const [values, setValues] = useState(() => gaps.answers.map(() => ""));
  const [checked, setChecked] = useState(false);
  const [sound, setSound] = useState<"idle" | "playing" | "silent">("playing");
  const [device, setDevice] = useState(!url);
  // Every play, stop and unmount starts a new run; a playback from an older run may not touch the state.
  const run = useRef(0);

  const listen = async (speed: number) => {
    const mine = ++run.current;
    const { en } = entry.ex[1];
    stopAudio();
    setSound("playing");
    setDevice(!url);
    let heard = await play(url, en, settings.accent, speed, false);
    if (mine !== run.current) return;
    if (heard === "unavailable") {
      setDevice(true);
      const voice = await hasDeviceVoice();
      if (mine !== run.current) return;
      heard = voice ? await play(null, en, settings.accent, speed) : "unsupported";
      if (mine !== run.current) return;
    }
    setSound(heard === "unsupported" ? "silent" : "idle");
  };
  const stop = () => {
    run.current++;
    stopAudio();
    setSound("idle");
  };

  useEffect(() => {
    void listen(rate);
    return () => {
      run.current++;
      stopAudio();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useReplayKey(() => void listen(rate));

  const results = gaps.answers.map((answer, k) => gapCorrect(values[k], answer));
  const right = results.filter(Boolean).length;
  const check = () => {
    setChecked(true);
    onCheck(right);
    void cue(right === results.length ? "correct" : "wrong");
  };

  return (
    <section className="typing-stage write-stage">
      <p className="stage-label">
        <span className="dot dot-review" /> {t("listening_prompt")}
      </p>
      <div className="listening-controls">
        <button type="button" className="btn btn-ghost" onClick={() => (sound === "playing" ? stop() : void listen(rate))}>
          {sound === "playing" ? <Square size={16} /> : <Volume2 size={18} />} {t(sound === "playing" ? "listening_stop" : "listen_again")}
        </button>
        <div className="segmented" role="group" aria-label={t("listening_speed")}>
          {SPEEDS.map((speed) => (
            <button
              key={speed}
              type="button"
              className={rate === speed ? "is-on" : ""}
              aria-pressed={rate === speed}
              onClick={() => {
                onRate(speed);
                void listen(speed);
              }}
            >
              {speed}x
            </button>
          ))}
        </div>
        {device && sound !== "silent" && <small className="listening-device">{t("listening_device")}</small>}
      </div>
      {sound === "silent" && (
        <p className="listening-silent" role="alert">
          {t("listening_silent")}
        </p>
      )}
      {!checked && sound !== "silent" && (
        <ListeningForm gaps={gaps} values={values} onChange={setValues} onSubmit={check} />
      )}
      {checked && (
        <ListeningResult entry={entry} gaps={gaps} values={values} results={results} />
      )}
      {(checked || sound === "silent") && (
        <button className="btn btn-primary btn-xl" onClick={onNext} autoFocus>
          {t(last ? "see_result" : "continue_label")} <ArrowRight size={20} />
        </button>
      )}
      <p className="muted typing-help">
        {!checked && sound !== "silent" && t("listening_help")} {place}
      </p>
    </section>
  );
}
