"use client";
import { ArrowRight, BookOpen, Pause, Play, RefreshCw, Square } from "lucide-react";
import { Fragment, memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { prefetch, useAtlas } from "../atlas/context";
import type { Entry } from "../atlas/types";
import { topicLabel, tr, useT } from "../i18n";
import { stopAudio } from "../lib/audio";
import { passage } from "../lib/drills";
import { evidenceParagraph, GAP_MAX_CHARS, gapCorrect, isAnswered, optionOrder, parsePassages, type ReadingAnswer, type ReadingPassage } from "../lib/reading";
import { findHeadword, sentenceAt } from "../lib/notes";
import { go, openWord } from "../lib/router";
import { shuffle, splitHighlight } from "../lib/text";
import { readingKey, readingStore, useReadingProgress, type ReadingAttempt } from "../store/reading";
import { noteWord } from "../ui/NoteSheet";
import { saveFile } from "../ui/share";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

const scrollToParagraph = (n: number) => document.getElementById(`reading-p${n}`)?.scrollIntoView({ behavior: "smooth", block: "center" });

type Voice = ReturnType<typeof useReadAloud>;
/** The device reads a passage aloud; `at` is the paragraph it has reached. */
function useReadAloud() {
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [at, setAt] = useState(-1);
  const utterances = useRef<SpeechSynthesisUtterance[]>([]);
  useEffect(() => stopAudio, []);
  const ended = () => {
    setSpeaking(false);
    setPaused(false);
    setAt(-1);
  };
  const stop = () => {
    utterances.current = [];
    stopAudio();
    ended();
  };
  const read = (paragraphs: string[]) => {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    stop();
    utterances.current = paragraphs.map((text, index) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-GB";
      utterance.onstart = () => {
        setAt(index);
        scrollToParagraph(index + 1);
      };
      if (index === paragraphs.length - 1) utterance.onend = ended;
      // The sound of a word cuts the reading short, which is reported as an error.
      utterance.onerror = () => utterances.current.includes(utterance) && ended();
      return utterance;
    });
    setSpeaking(true);
    for (const utterance of utterances.current) window.speechSynthesis.speak(utterance);
  };
  const toggle = () => {
    if (paused) window.speechSynthesis?.resume();
    else window.speechSynthesis?.pause();
    setPaused(!paused);
  };
  return { speaking, paused, at, read, stop, toggle };
}

/** One choice of several, as a chip. */
const Choice = ({ on, onPick, children }: { on: boolean; onPick: () => void; children: ReactNode }) => (
  <button className={`chip-btn ${on ? "is-on" : ""}`} aria-pressed={on} onClick={onPick}>
    {children}
  </button>
);

export function Reading() {
  const t = useT();
  const atlas = useAtlas();
  const [mode, setMode] = useState<"passage" | "sentences">("passage");
  const [topic, setTopic] = useState(() => atlas.topics[0][0]);
  const [seed, setSeed] = useState(() => Date.now());
  const [lines, setLines] = useState<Entry[] | null>(null);
  const [passages, setPassages] = useState<ReadingPassage[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const voice = useReadAloud();

  useEffect(() => {
    const controller = new AbortController();
    setLoadError("");
    setPassages(null);
    fetch(`${BASE}/atlas/reading/passages.json`, { signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error(tr("reading_load_failed")); return r.json(); })
      .then((v: unknown) => { if (!controller.signal.aborted) { const parsed = parsePassages(v); readingStore.library(parsed); setPassages(parsed); } })
      .catch((e: Error) => { if (!controller.signal.aborted) setLoadError(e.message); });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    let live = true;
    setLines(null);
    const ti = atlas.topics.findIndex((tp) => tp[0] === topic);
    const ids = shuffle(atlas.words.filter((w) => w.topic === ti), seed).slice(0, 18).map((w) => w.id);
    void prefetch(atlas, ids).then((list) => { if (live) setLines(passage(list.filter((e): e is Entry => !!e), 6)); });
    return () => { live = false; };
  }, [atlas, topic, seed]);

  const topicPassages = useMemo(() => passages?.filter((p) => p.topic === topic) ?? [], [passages, topic]);
  const current = topicPassages.find((p) => p.id === selected) ?? topicPassages[0];

  return <div className="page reading">
    <header className="page-head">
      <div className="book-spot" data-book="" />
      <h1 className="display">{t("reading_title")}</h1>
      <p className="lede">{t("reading_lede")}</p>
    </header>
    <div className="chips reading-topics">
      <Choice on={mode === "passage"} onPick={() => { voice.stop(); setMode("passage"); }}><BookOpen size={15} /> {t("reading_full_passages")}</Choice>
      <Choice on={mode === "sentences"} onPick={() => { voice.stop(); setMode("sentences"); }}>{t("reading_topic_sentences")}</Choice>
    </div>
    <div className="chips chips-scroll reading-topics" role="group" aria-label={t("topic_group")}>{atlas.topics.map(([key, name]) => <Choice key={key} on={topic === key} onPick={() => { voice.stop(); setTopic(key); setSelected(null); }}>{topicLabel(t, name)}</Choice>)}</div>
    {mode === "passage" ? <>
      {loadError ? <section className="panel" role="alert"><p>{loadError} {t("reading_no_grading")}</p><button className="btn btn-primary" onClick={() => setReload((n) => n + 1)}>{t("reading_retry")}</button></section> : passages === null ? <p role="status" style={{ minHeight: "100vh" }}>{t("reading_loading")}</p> : !current ? <p>{t("reading_no_passages")}</p> : <>
        <div className="chips reading-topics">{topicPassages.map((p, i) => <Choice key={p.id} on={current.id === p.id} onPick={() => { voice.stop(); setSelected(p.id); }}>{t("reading_article").replace("{n}", String(i + 1)).replace("{name}", p.author ?? t("reading_academic_overview"))}</Choice>)}</div>
        <Reader key={readingKey(current)} passage={current} voice={voice} />
      </>}
    </> : <section className="panel passage">
      <p className="muted">{t("reading_sentences_note")}</p>
      {lines === null ? <p role="status">{t("reading_loading_sentences")}</p> : lines.length ? <div className="passage-body">{lines.map((e) => <Line key={e.id} entry={e} />)}</div> : <p>{t("reading_no_sentences")}</p>}
      <div className="passage-actions"><button className="btn btn-primary" onClick={() => setSeed(Date.now())}><RefreshCw size={18} /> {t("reading_new_sentences")}</button></div>
    </section>}
    <div className="passage-actions"><button className="btn btn-ghost" onClick={() => go({ page: "atlas", topic })}>{t("reading_browse_atlas")} <ArrowRight size={18} /></button></div>
  </div>;
}

/** Every word of 3+ letters is a button: a known headword opens its card, any other word opens the note sheet. `vocab` maps the highlighted forms to atlas ids. */
const Words = memo(function Words({ text, vocab, source }: { text: string; vocab?: Map<string, string>; source?: string }) {
  const t = useT();
  const atlas = useAtlas();
  const pick = (word: string, at: number, known?: string) => {
    const id = known ?? findHeadword(atlas, word);
    if (id) return openWord(id);
    // Opening the sheet is a lookup like any other, so the attempt counts as assisted.
    window.dispatchEvent(new Event("stella:dictionary"));
    noteWord(word.toLowerCase(), sentenceAt(text, at).trim(), source);
  };
  let at = 0;
  return <>{text.split(/([a-zA-Z]{3,})/g).map((part, j) => {
    const start = at;
    at += part.length;
    if (j % 2 === 0) return part;
    const known = vocab?.get(part.toLowerCase());
    return <button key={j} className={known ? "passage-word" : "passage-token"} onClick={() => pick(part, start, known)} title={known ? t("open_card").replace("{word}", part) : undefined}>{part}</button>;
  })}</>;
});

/** Listen, or pause and stop. */
function ReaderAudio({ voice, paragraphs }: { voice: Voice; paragraphs: string[] }) {
  const t = useT();
  return <div className="passage-actions reading-audio">
    {!voice.speaking ? <button className="btn btn-ghost" onClick={() => voice.read(paragraphs)} disabled={typeof window.speechSynthesis === "undefined"}><Play size={17} /> {t("reading_listen")}</button> : <>
      <button className="btn btn-ghost" onClick={voice.toggle}>{voice.paused ? <Play size={17} /> : <Pause size={17} />} {t(voice.paused ? "reading_resume" : "reading_pause")}</button>
      <button className="btn btn-ghost" onClick={voice.stop}><Square size={16} /> {t("reading_stop")}</button>
    </>}
  </div>;
}

function GapField({ passage: p, i, given }: { passage: ReadingPassage; i: number; given: ReadingAnswer | undefined }) {
  const t = useT();
  const [before, after] = p.questions[i].question.split(/_{4,}/);
  return <>
    <legend>{i + 1}. {before}<input className="reading-gap" type="text" value={typeof given === "string" ? given : ""} maxLength={GAP_MAX_CHARS} autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label={t("reading_gap_label").replace("{n}", String(i + 1))} onChange={(e) => readingStore.answer(p, i, e.target.value)} />{after}</legend>
    <p className="muted">{t("reading_gap_rule")}</p>
  </>;
}

/** Whether question `i` was answered correctly, why, and where the passage says so. */
function Verdict({ passage: p, i, given }: { passage: ReadingPassage; i: number; given: ReadingAnswer | undefined }) {
  const t = useT();
  const q = p.questions[i];
  const right = q.type === "gap" ? typeof given === "string" && gapCorrect(q, given) : given === q.answer;
  const evidence = evidenceParagraph(p, i)!;
  return <div className="reading-feedback"><p>{t(right ? "reading_correct" : "reading_incorrect").replace("{answer}", q.type === "gap" ? q.accept[0] : q.options[q.answer])}</p><p>{q.explanation}</p><a href={`#reading-p${evidence}`} onClick={(e) => { e.preventDefault(); scrollToParagraph(evidence); }}>{t("reading_evidence").replace("{n}", String(evidence))}</a></div>;
}

function Questions({ passage: p, attempt, error, onError }: { passage: ReadingPassage; attempt: ReadingAttempt | undefined; error: string; onError: (message: string) => void }) {
  const t = useT();
  const submitted = attempt?.submitted !== undefined;
  const submit = () => {
    try {
      readingStore.submit(p);
    } catch (e) {
      onError((e as Error).message);
    }
  };
  return <div className="reading-questions">
    <h3>{t("reading_questions_title")}</h3>
    {submitted && <p role="status">{t("reading_result").replace("{score}", String(attempt.correct)).replace("{total}", String(p.questions.length)).replace("{mode}", attempt.assisted ? t("reading_assisted") : t("reading_unassisted"))}</p>}
    {p.questions.map((q, i) => {
      const given = attempt?.answers[i];
      return <Fragment key={i}>
        {q.type !== p.questions[i - 1]?.type && <h4 className="reading-group">{t(`reading_group_${q.type}`)}</h4>}
        <fieldset className="reading-question" disabled={submitted || !!error}>
          {q.type === "gap" ? <GapField passage={p} i={i} given={given} /> : <>
            <legend>{i + 1}. {q.question}</legend>
            {optionOrder(p, i).map((j) => <label className="reading-option" key={j}><input type="radio" name={`${p.id}-q${i}`} checked={given === j} onChange={() => readingStore.answer(p, i, j)} />{q.options[j]}</label>)}
          </>}
          {submitted && <Verdict passage={p} i={i} given={given} />}
        </fieldset>
      </Fragment>;
    })}
    {!submitted && <button className="btn btn-primary" disabled={!p.questions.every((q, i) => isAnswered(q, attempt?.answers[i])) || !!error} onClick={submit}>{t("reading_submit")}</button>}
  </div>;
}

function Reader({ passage: p, voice }: { passage: ReadingPassage; voice: Voice }) {
  const t = useT();
  const atlas = useAtlas();
  const { progress, error } = useReadingProgress();
  const attempt = progress.attempts[readingKey(p)];
  const supported = p.questions.length > 0 && p.questions.every((_, i) => !!evidenceParagraph(p, i));
  const [message, setMessage] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const vocab = useMemo(() => new Map(p.vocabulary.filter((v) => { const word = atlas.byId.get(v.id); return word && word.cefr >= 2; }).map((v) => [v.word.toLowerCase(), v.id])), [p, atlas]);
  useEffect(() => {
    const assist = () => { if (supported) readingStore.assist(p); };
    window.addEventListener("stella:dictionary", assist);
    if (new URLSearchParams(location.search).has("w")) assist();
    return () => window.removeEventListener("stella:dictionary", assist);
  }, [p, supported]);
  const download = () => saveFile(new Blob([readingStore.export()], { type: "application/json" }), "stella-reading-backup.json");
  if (p.author) return <section className="panel passage"><h2>{p.title}</h2><p role="status">{t("reading_quarantined")}</p></section>;
  return <section className="panel passage">
    <h2>{p.title}</h2>
    <p className="muted">{t("reading_meta").replace("{cefr}", p.cefr).replace("{n}", String(p.wordCount))}</p>
    {p.source && <p className="muted">{t("reading_source").replace("{source}", p.source)}</p>}
    <p className="muted">{t("reading_draft")} {supported ? t("reading_submit_note") : t("reading_explore_only")}</p>
    {error && <p role="alert">{error}</p>}
    <ReaderAudio voice={voice} paragraphs={p.paragraphs} />
    <div className="passage-body">{p.paragraphs.map((text, i) => <p className={`passage-line ${voice.at === i ? "is-speaking" : ""}`} lang="en" id={`reading-p${i + 1}`} key={i}><span className="muted">[{i + 1}] </span><Words text={text} vocab={vocab} source={p.title} /></p>)}</div>
    <div className="passage-actions">{p.vocabulary.filter((v) => atlas.byId.has(v.id)).slice(0, 30).map((v) => <button className="chip-btn" key={v.id} onClick={() => openWord(v.id)}>{v.word}</button>)}</div>
    {supported && <Questions passage={p} attempt={attempt} error={error} onError={setMessage} />}
    <div className="passage-actions">
      <button className="btn btn-ghost" onClick={download}>{t("reading_export")}</button>
      <button className="btn btn-ghost" disabled={!!error} onClick={() => file.current?.click()}>{t("reading_import")}</button>
      <input ref={file} type="file" accept="application/json" hidden onChange={async (e) => { const selected = e.target.files?.[0]; if (!selected) return; try { readingStore.import(await selected.text()); setMessage(t("reading_merged")); } catch (err) { setMessage((err as Error).message); } e.target.value = ""; }} />
    </div>
    <p className="muted">{t("reading_storage_note")}</p>
    {message && <p role="status">{message}</p>}
  </section>;
}

function Line({ entry }: { entry: Entry }) {
  const parts = splitHighlight(entry.ex[0].en, entry.w);
  return <p className="passage-line" lang="en"><Words text={entry.ex[0].en} vocab={parts ? new Map([[parts[1].toLowerCase(), entry.id]]) : undefined} /></p>;
}
