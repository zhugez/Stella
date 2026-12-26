"use client";
import { ArrowRight, Lightbulb, RotateCcw, Share2, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { prefetch, useAtlas, useEntry } from "../atlas/context";
import type { Atlas, Entry, Example, WordRef } from "../atlas/types";
import { useT, type TranslationKey } from "../i18n";
import { play, stopAudio } from "../lib/audio";
import { burst } from "../lib/burst";
import { cue } from "../lib/sound";
import { cheer } from "../book/BookWorld";
import { isNoel } from "../lib/noel";
import { isNoteId, noteAllowedInSession } from "../lib/notes";
import { go } from "../lib/router";
import { accepts } from "../lib/spelling";
import { gap, hasCjk, ipaOf, normalize, viText } from "../lib/text";
import { answer, advance, buildSession, glossParts, gradeFor, sessionStats } from "../store/session";
import { Rating } from "../store/srs";
import { store, useStore, type ActiveSession, type QuizKind, type Step } from "../store/store";
import { EntryView, Highlight } from "../ui/EntryView";
import { Illustration } from "../ui/Illustration";
import { NoteBadge } from "../ui/NoteBadge";
import { Postmark } from "../ui/Postmark";
import { sheetOpen } from "../ui/Sheet";
import { Galaxy } from "../galaxy/Galaxy";
import { AmbiencePicker } from "../ui/Ambience";
import { Ring } from "../ui/Ring";
import { Options } from "../ui/Options";
import { Speak } from "../ui/Speak";
import { shareSession } from "../ui/shareSession";

export function Learn() {
  const atlas = useAtlas();
  const session = useStore((s) => s.progress.session);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const { progress, settings } = store.get();
    if (!progress.session) {
      const s = buildSession(atlas, progress, settings);
      if (!s.steps.length) {
        go({ page: "today" }, null, true);
        return;
      }
      store.progress((p) => ({ ...p, session: s }));
    }
  }, [atlas]);

  const ids = useMemo(() => [...new Set(session?.steps.map((s) => s.id) ?? [])], [session?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ids.length) return;
    let live = true;
    // Load the first chunk before rendering, the rest in the background.
    prefetch(atlas, ids.slice(0, 6)).then(() => live && setReady(true));
    void prefetch(atlas, ids);
    return () => {
      live = false;
    };
  }, [atlas, ids]);

  useEffect(() => () => stopAudio(), []);

  if (!session || !ready) return <div className="learn learn-loading"><span className="spinner" /></div>;
  if (session.finished || session.index >= session.steps.length) return <Summary session={session} />;
  return <Runner session={session} />;
}

function Runner({ session }: { session: ActiveSession }) {
  const t = useT();
  const step = session.steps[session.index];
  const total = session.steps.length;
  const noel = isNoel();
  const exit = () => {
    stopAudio();
    go({ page: "today" });
  };
  return (
    <div className="learn">
      <header className="learn-top">
        <button className="icon-btn" onClick={exit} aria-label={t("pause_return")}>
          <X size={22} />
        </button>
        <div className={`learn-progress ${noel ? "is-lights" : ""}`} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={session.index}>
          <span style={noel ? { clipPath: `inset(0 ${100 - (session.index / total) * 100}% 0 0)` } : { transform: `scaleX(${Math.max(0.01, session.index / total)})` }} />
        </div>
        <span className="learn-count">
          {session.index + 1}
          <small>/{total}</small>
        </span>
        <NoteBadge compact page={t("note_src_session")} disabled={!noteAllowedInSession(step, session.pending, false)} />
        <AmbiencePicker />
      </header>
      <main className="learn-stage" key={`${session.id}-${session.index}`}>
        {step.kind === "intro" ? <Intro step={step} /> : step.kind === "recall" ? <Recall step={step} session={session} /> : <Quiz step={step} session={session} />}
      </main>
    </div>
  );
}

function useStepTimer() {
  const t = useRef(performance.now());
  return () => (performance.now() - t.current) / 1000;
}

/** Says the word once it is there, if the learner wants that. */
function useAutoplay(entry: Entry | null | undefined) {
  const atlas = useAtlas();
  const { autoplay, accent } = useStore((s) => s.settings);
  useEffect(() => {
    if (entry && autoplay) void play(atlas.audio(entry, accent), entry.w, accent);
  }, [entry, atlas, autoplay, accent]);
}

function Intro({ step }: { step: Step }) {
  const t = useT();
  const { entry } = useEntry(step.id);
  const elapsed = useStepTimer();
  useAutoplay(entry);
  const next = useCallback(() => {
    stopAudio();
    void cue("flip");
    advance(elapsed(), step);
  }, [elapsed, step]);
  useKeys({ Enter: next, " ": next });
  if (!entry) return <span className="spinner" />;
  return (
    <div className="intro">
      <p className="stage-label">
        <span className="dot dot-new" /> {t("first_meeting")}
      </p>
      <EntryView entry={entry} mode="intro" />
      <footer className="learn-actions">
        <button className="btn btn-primary btn-xl" onClick={next} autoFocus>
          {t("know_it")} <ArrowRight size={20} />
        </button>
        <span className="hint-keys">
          <kbd>Enter</kbd> {t("continue_label")}
        </span>
      </footer>
    </div>
  );
}

const KIND_LABEL: Record<QuizKind, TranslationKey> = {
  meaning: "quiz_meaning",
  picture: "quiz_picture",
  listen: "quiz_listen",
  spell: "quiz_spell",
  recall: "quiz_recall",
  dictation: "quiz_dictation",
};

type QuizStep = Step & { kind: QuizKind };

const senseText = (entry: Entry, sense: Entry["senses"][number]) => viText(sense) || (isNoteId(entry.id) ? sense.en : "");
/** Index gloss for datasets that store a Vietnamese one; empty otherwise. */
const shortGloss = (ref: WordRef) => (hasCjk(ref.zh) ? "" : ref.zh);
/** What a word means, as an answer to choose, in the language being learned from. */
const meaningLabel = (o: WordRef, pair: string) => (pair === "vi-zh" ? o.zh_word || o.word : pair === "vi-fr" ? o.fr_word || o.word : o.vi || (!hasCjk(o.zh) ? o.zh : o.word));
/** Sense lines under the short gloss, without one that only repeats it ("n. thứ Năm" twice). */
const senseLine = (entry: Entry, ref: WordRef) => {
  const gloss = normalize(glossParts(shortGloss(ref)).text);
  return entry.senses
    .slice(0, 2)
    .filter((s) => normalize(senseText(entry, s)) !== gloss)
    .map((s) => `${s.pos} ${senseText(entry, s)}`)
    .join("　");
};

/** Which example sentence a step uses; falls back to the first when the second is missing or has no gap. */
function exIndex(step: QuizStep, entry: Entry, atlas: Atlas): 0 | 1 {
  const second = entry.ex[1];
  if (step.ex !== 1 || !second || !gap(second.en, entry.w)) return 0;
  return step.kind === "dictation" && !atlas.audio(entry, "ex2") ? 0 : 1;
}

function StageLabel({ step, session }: { step: QuizStep; session: ActiveSession }) {
  const t = useT();
  const kind = t(step.kind === "picture" && step.plain ? "quiz_cloze" : KIND_LABEL[step.kind]);
  const final = step.kind === "recall" && !step.retry && !step.practice && session.newIds.includes(step.id);
  const text = step.retry ? `${t("review_again")} · ${kind}` : step.practice ? `${t("practice_check")} · ${kind}` : final ? t("final_check") : kind;
  return (
    <p className="stage-label">
      <span className={`dot ${step.retry ? "dot-retry" : step.practice || final ? "dot-new" : "dot-review"}`} />
      {text}
    </p>
  );
}

/** A sentence with the word left out until it is `shown`. */
function Cloze({ sentence, shown, className = "cloze" }: { sentence: NonNullable<ReturnType<typeof gap>>; shown: boolean; className?: string }) {
  return (
    <p className={className} lang="en">
      {sentence.before}
      <span className="blank">{shown ? sentence.hidden : "　　　"}</span>
      {sentence.after}
    </p>
  );
}

/** What is asked about: a picture, a word, a sound or a sentence. */
function Prompt({ step, entry, refw, answered, pictured, second, cloze, gapped }: { step: QuizStep; entry: Entry; refw: WordRef; answered: boolean; pictured: boolean; second: boolean; cloze: ReactNode; gapped: boolean }) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  if (pictured) return <Illustration src={atlas.img(entry)} word={answered ? entry.w : ""} topic={refw.topic} eager />;
  switch (step.kind) {
    case "meaning":
      return <PromptWord entry={entry} label={<span className="ipa">{ipaOf(entry, accent)}</span>} />;
    case "listen":
      return <ListenOrb play={(rate) => play(atlas.audio(entry, accent), entry.w, accent, rate)} />;
    case "dictation":
      return (
        <DictationPrompt url={atlas.audio(entry, second ? "ex2" : "ex")} text={entry.ex[second ? 1 : 0]?.en ?? entry.w} accent={accent}>
          {gapped && cloze}
        </DictationPrompt>
      );
    case "spell":
      return <SpellMeaning entry={entry} refw={refw} />;
    default:
      return cloze;
  }
}

/** What follows from a question and its word: the sentence, the answer to type, and which side of the card shows. */
function layOut(step: QuizStep, entry: Entry, atlas: Atlas, answered: boolean) {
  const idx = exIndex(step, entry, atlas);
  const example: Example | undefined = entry.ex[idx];
  const sentence = example ? gap(example.en, entry.w) : null;
  const typed = step.kind === "spell" || step.kind === "dictation";
  const meanings = step.kind === "meaning" || step.kind === "listen";
  const pictured = !step.plain && ((step.kind === "picture" && idx === 0) || step.kind === "spell");
  return {
    second: idx === 1,
    example,
    sentence,
    typed,
    meanings,
    pictured,
    // The answer turns the card over to its picture, unless the prompt is a sentence that is now complete.
    turned: answered && !pictured && (meanings || typed),
    // Dictation types the form heard in the sentence; without a gap it falls back to the headword.
    target: step.kind === "dictation" && sentence ? sentence.hidden : entry.w,
  };
}

/** The sentence beside a prompt that shows something else; spelling also gives the meaning there. */
function SideCloze({ step, entry, refw, answered, layout, cloze }: { step: QuizStep; entry: Entry; refw: WordRef; answered: boolean; layout: ReturnType<typeof layOut>; cloze: ReactNode }) {
  const { sentence, pictured, turned } = layout;
  if (step.kind === "spell")
    return (
      <div className="cloze-block">
        {pictured && <SpellMeaning entry={entry} refw={refw} />}
        {sentence && <Cloze sentence={sentence} shown={answered} className="cloze cloze-sm" />}
      </div>
    );
  return (step.kind === "picture" && pictured) || (step.kind === "dictation" && turned && sentence) ? cloze : null;
}

function Quiz({ step, session }: { step: QuizStep; session: ActiveSession }) {
  const { entry } = useEntry(step.id);
  const elapsed = useStepTimer();
  return entry ? <Question step={step} session={session} entry={entry} elapsed={elapsed} /> : <span className="spinner" />;
}

function Question({ step, session, entry, elapsed }: { step: QuizStep; session: ActiveSession; entry: Entry; elapsed: () => number }) {
  const atlas = useAtlas();
  const ref = atlas.byId.get(step.id)!;
  const settings = useStore((s) => s.settings);
  const pending = session.pending;
  const [hints, setHints] = useState(0);
  const options = useMemo(() => (step.options ?? []).map((id) => atlas.byId.get(id)!).filter(Boolean), [atlas, step.options]);
  const layout = layOut(step, entry, atlas, !!pending);
  const { second, example, sentence, typed, meanings, pictured, turned, target } = layout;

  const submit = useCallback(
    (value: string, correct: boolean) => {
      if (pending) return;
      const ms = elapsed() * 1000;
      // Two or more hints mean the word was not remembered, even when the typed answer is right.
      const ok = correct && hints < 2;
      if (ok) {
        const el = document.querySelector<HTMLElement>(typed ? ".slots" : `[data-option="${value}"]`);
        const r = el?.getBoundingClientRect();
        if (r) burst(r.left + r.width / 2, r.top + r.height / 2);
        cheer();
      }
      void cue(ok ? "correct" : "wrong");
      answer(atlas, step, ok, gradeFor(step.kind, ok, ms, hints), value, ms);
      void play(atlas.audio(entry, settings.accent), entry.w, settings.accent);
    },
    [pending, elapsed, settings, atlas, step, hints, entry, typed],
  );

  const next = useCallback(() => {
    stopAudio();
    advance(elapsed(), step);
  }, [elapsed, step]);

  useEffect(() => {
    if (step.kind === "listen" && !pending) void play(atlas.audio(entry, settings.accent), entry.w, settings.accent);
  }, [step.kind, entry, atlas, settings.accent, pending]);

  const keys: Record<string, () => void> = {};
  if (pending) {
    keys.Enter = next;
    keys[" "] = next;
  } else {
    options.forEach((o, i) => (keys[String(i + 1)] = () => submit(o.id, o.id === ref.id)));
  }
  useKeys(keys);

  const cloze = <div className="cloze-block">{sentence ? <Cloze sentence={sentence} shown={!!pending} /> : <p className="cloze" lang="en">{senseText(entry, entry.senses[0])}</p>}</div>;

  return (
    <div className={`quiz quiz-${step.kind} ${pending ? (pending.correct ? "is-right" : "is-wrong") : ""}`}>
      <section className={`prompt ${turned ? "is-flipped" : ""}`}>
        <Prompt step={step} entry={entry} refw={ref} answered={!!pending} pictured={pictured || turned} second={second} cloze={cloze} gapped={!!sentence} />
      </section>

      <div className="quiz-side">
        <StageLabel step={step} session={session} />
        <SideCloze step={step} entry={entry} refw={ref} answered={!!pending} layout={layout} cloze={cloze} />
        {typed ? (
          <SpellInput target={target} pending={pending} hints={hints} onHint={() => setHints((h) => Math.min(target.split("/")[0].length - 1, h + 1))} onSubmit={(v) => submit(v, accepts(v, target))} />
        ) : (
          <Options
            items={options.map((o) => ({ id: o.id, label: meanings ? meaningLabel(o, settings.langPair) : o.word }))}
            answer={ref.id}
            picked={pending?.value}
            lang={meanings ? "vi" : "en"}
            className={meanings ? "options-zh" : "options-en"}
            onPick={(id) => submit(id, id === ref.id)}
          />
        )}
      </div>

      {pending?.correct && <Postmark />}
      {!pending && <div className="ruled" aria-hidden="true" />}
      {pending && (
        <Feedback
          entry={entry}
          refw={ref}
          correct={pending.correct}
          hinted={typed && !pending.correct && accepts(pending.value, target)}
          example={example}
          inPrompt={!!sentence && !meanings}
          onNext={next}
        />
      )}
    </div>
  );
}

/** The word itself as the question, with its sound. */
function PromptWord({ entry, label }: { entry: Entry; label?: ReactNode }) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  return (
    <div className="prompt-word">
      <h2 className="headword" lang="en" style={{ "--n": Math.max(...entry.w.split(/[\s/-]/).map((part) => part.length)) } as React.CSSProperties}>
        {entry.w}
      </h2>
      <Speak url={atlas.audio(entry, accent)} text={entry.w} accent={accent} label={label} />
    </div>
  );
}

function SpellMeaning({ entry, refw }: { entry: Entry; refw: WordRef }) {
  const { pos, text } = glossParts(shortGloss(refw));
  const definition = senseText(entry, entry.senses[0]);
  return (
    <div>
      <p className="spell-zh">
        <span className="pos">{pos || entry.senses[0].pos}</span> {text || definition}
      </p>
      {text && definition && definition !== text && <p className="spell-sub">{definition}</p>}
    </div>
  );
}

function ListenOrb({ play }: { play: (rate?: number) => void }) {
  const t = useT();
  return (
    <div className="prompt-listen">
      <button className="listen-orb" onClick={() => play()} aria-label={t("listen_again")}>
        <Volume2 size={36} strokeWidth={1.6} />
        <span />
      </button>
      <button className="link" onClick={() => play(0.7)}>
        {t("listen_slower")}
      </button>
    </div>
  );
}

function DictationPrompt({ url, text, accent, children }: { url: string | null; text: string; accent: "uk" | "us"; children: ReactNode }) {
  useEffect(() => {
    void play(url, text, accent);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="prompt-dictation">
      <ListenOrb play={(rate) => play(url, text, accent, rate)} />
      {children}
    </div>
  );
}

function SpellInput({ target, pending, hints, onHint, onSubmit }: { target: string; pending?: { correct: boolean; value: string }; hints: number; onHint: () => void; onSubmit: (v: string) => void }) {
  const t = useT();
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  // Alternatives such as "cheque/check" show the first spelling in the boxes; either one is accepted.
  const shape = target.split("/")[0];
  const prefix = shape.slice(0, hints);
  useEffect(() => {
    if (hints && !normalize(value).startsWith(normalize(prefix))) setValue(prefix);
    input.current?.focus();
  }, [hints]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = pending ? pending.value : value;
  const accepted = !!pending && accepts(pending.value, target);
  return (
    <form
      className="spell"
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending && value.trim()) onSubmit(value);
      }}
    >
      <div className="slots" style={{ "--n": shape.length } as React.CSSProperties} aria-hidden="true" onClick={() => input.current?.focus()}>
        {Array.from(shape).map((ch, i) => {
          const typed = shown[i];
          const ok = accepted || (typed !== undefined && typed.toLowerCase() === ch.toLowerCase());
          return (
            <span key={i} className={`slot ${ch === " " ? "slot-space" : ""} ${typed !== undefined ? (pending ? (ok ? "is-ok" : "is-bad") : "is-filled") : ""} ${!pending && i === shown.length ? "is-caret" : ""}`}>
              {pending && !pending.correct ? ch : typed ?? ""}
            </span>
          );
        })}
      </div>
      <input
        ref={input}
        className="spell-input"
        value={shown}
        onChange={(e) => !pending && setValue(e.target.value.slice(0, shape.length + 6))}
        autoFocus
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        aria-label={t("spelling_input").replace("{n}", String(shape.length))}
        readOnly={!!pending}
      />
      {!pending && (
        <div className="spell-actions">
          <button type="button" className="btn btn-ghost" onClick={onHint} disabled={hints >= shape.length - 1}>
            <Lightbulb size={17} /> {t("hint_letter")}
          </button>
          <button type="submit" className="btn btn-primary" disabled={!value.trim()}>
            {t("submit")} <kbd>Enter</kbd>
          </button>
        </div>
      )}
      {!pending && hints > 0 && <p className="hint-rule">{t("hint_rule")}</p>}
    </form>
  );
}

function Recall({ step, session }: { step: QuizStep; session: ActiveSession }) {
  const t = useT();
  const atlas = useAtlas();
  const ref = atlas.byId.get(step.id)!;
  const { entry } = useEntry(step.id);
  const settings = useStore((s) => s.settings);
  const elapsed = useStepTimer();
  const [shown, setShown] = useState(false);
  const done = useRef(false);

  useAutoplay(entry);

  const choose = (remembered: boolean) => {
    if (!shown || done.current) return;
    done.current = true;
    const seconds = elapsed();
    if (remembered) cheer();
    void cue(remembered ? "correct" : "wrong");
    answer(atlas, step, remembered, remembered ? Rating.Good : Rating.Again, remembered ? "remembered" : "forgot", seconds * 1000);
    stopAudio();
    advance(seconds, step);
  };
  const reveal = () => setShown(true);

  useKeys(shown ? { "1": () => choose(false), "2": () => choose(true) } : { Enter: reveal, " ": reveal });

  if (!entry) return <span className="spinner" />;
  const ipa = ipaOf(entry, settings.accent);
  return (
    <div className="quiz quiz-recall">
      <section className={`prompt ${shown ? "is-flipped" : ""}`}>
        {shown ? (
          <Illustration src={atlas.img(entry)} word={entry.w} topic={ref.topic} eager />
        ) : (
          <PromptWord entry={entry} label={ipa ? <span className="ipa">{ipa}</span> : undefined} />
        )}
      </section>
      <div className="quiz-side">
        <StageLabel step={step} session={session} />
        {shown ? (
          <>
            <Answer entry={entry} refw={ref} example={entry.ex[0]} />
            <footer className="recall-actions">
              <button className="btn btn-terra btn-xl" onClick={() => choose(false)}>
                {t("recall_forgot")} <kbd>1</kbd>
              </button>
              <button className="btn btn-sage btn-xl" onClick={() => choose(true)}>
                {t("recall_remembered")} <kbd>2</kbd>
              </button>
            </footer>
          </>
        ) : (
          <div className="recall-ask">
            <p className="recall-hint">{t("recall_hint")}</p>
            <button className="btn btn-primary btn-xl" onClick={reveal} autoFocus>
              {t("reveal_meaning")} <kbd>Space</kbd>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** The word with its sound, meaning and example, shown once the learner has answered. `translated`: the prompt already shows the sentence, so give its translation instead. */
function Answer({ entry, refw, example, translated = false }: { entry: Entry; refw: WordRef; example?: Example; translated?: boolean }) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const senses = isNoteId(entry.id) ? "" : senseLine(entry, refw);
  return (
    <div className="answer">
      <p className="answer-word">
        <b lang="en">{entry.w}</b>
        <span className="ipa">{ipaOf(entry, accent)}</span>
        <Speak url={atlas.audio(entry, accent)} text={entry.w} accent={accent} size="sm" />
      </p>
      <div>
        <p className="answer-gloss">{shortGloss(refw)}</p>
        {senses && <p className="answer-senses">{senses}</p>}
        {example && translated && viText(example) && <p className="answer-senses">{viText(example)}</p>}
        {example && !translated && (
          <p className="answer-ex" lang="en">
            <Highlight text={example.en} word={entry.w} />
          </p>
        )}
      </div>
    </div>
  );
}

function Feedback({ entry, refw, correct, hinted, example, inPrompt, onNext }: { entry: Entry; refw: WordRef; correct: boolean; hinted: boolean; example?: Example; inPrompt: boolean; onNext: () => void }) {
  const t = useT();
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    btn.current?.focus({ preventScroll: true });
    // On a short screen the sticky panel would cover the options; scroll it down to its place below them.
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, []);
  return (
    <div className={`feedback ${correct ? "is-right" : "is-wrong"}`} role="status">
      <div className="feedback-text">
        <p className="feedback-verdict">{correct ? t("feedback_correct") : hinted ? t("feedback_hinted") : t("feedback_wrong")}</p>
        <Answer entry={entry} refw={refw} example={example} translated={inPrompt} />
      </div>
      <button ref={btn} className={`btn btn-xl ${correct ? "btn-sage" : "btn-terra"}`} onClick={onNext}>
        {t("continue_label")} <ArrowRight size={20} />
      </button>
    </div>
  );
}

function Summary({ session }: { session: ActiveSession }) {
  const t = useT();
  const atlas = useAtlas();
  useEffect(() => {
    void cue("complete");
    cheer();
  }, []);
  const stats = sessionStats(session);
  const words = [...new Set(session.steps.map((s) => s.id))].map((id) => atlas.byId.get(id)!).filter(Boolean);
  const wrong = words.filter((w) => session.graded[w.id] === Rating.Again);
  const minutes = session.secs === undefined ? null : Math.max(1, Math.round(session.secs / 60));
  const done = () => {
    store.progress((p) => ({ ...p, session: null }));
    go({ page: "today" });
  };
  const again = () => {
    const { progress, settings } = store.get();
    store.progress((p) => ({ ...p, session: buildSession(atlas, progress, settings, { ids: wrong.map((w) => w.id) }) }));
  };
  return (
    <div className="learn">
      <main className="learn-stage">
        <div className="album">
          <section className="album-result">
            <p className="eyebrow">{t("session_complete")}</p>
            <h1 className="display">{stats.accuracy >= 90 ? t("summary_excellent") : stats.accuracy >= 60 ? t("summary_steady") : t("summary_missed")}</h1>
            <div className="summary-sky">
              <Galaxy mode="mini" highlight={words.map((w) => w.id)} ignite />
              <p>{t("lit_up_today").replace("{n}", String(words.length))}</p>
            </div>
            <div className="summary-stats">
              <Ring value={stats.accuracy / 100} size={104} tone={stats.accuracy >= 60 ? "sage" : "terra"}>
                <b>{stats.accuracy}%</b>
                <small>{t("first_try")}</small>
              </Ring>
              <dl>
                <div>
                  <dt>{t("new_label")}</dt>
                  <dd>{session.newIds.length}</dd>
                </div>
                <div>
                  <dt>{t("review_label")}</dt>
                  <dd>{session.reviewIds.length}</dd>
                </div>
                {minutes !== null && (
                  <div>
                    <dt>{t("time_label")}</dt>
                    <dd>
                      {minutes}
                      <small>{t("mins")}</small>
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </section>
          <section className="album-stamps">
            {(stats.recall.n > 0 || stats.choice.n > 0) && (
              <p className="summary-split">
                {stats.recall.n > 0 && <span>{t("summary_recall").replace("{ok}", String(stats.recall.ok)).replace("{n}", String(stats.recall.n))}</span>}
                {stats.choice.n > 0 && <span>{t("summary_choice").replace("{ok}", String(stats.choice.ok)).replace("{n}", String(stats.choice.n))}</span>}
              </p>
            )}
            <ul className="summary-words">
              {words.map((w, i) => (
                <li key={w.id} className={session.graded[w.id] === Rating.Again ? "is-wrong" : ""} style={{ "--i": Math.min(i, 24) } as React.CSSProperties}>
                  <div>
                    <Illustration src={atlas.img(w, "thumb")} word={w.word} topic={w.topic} />
                    <span lang="en">{w.word}</span>
                    <small>{viText(w)}</small>
                  </div>
                  {session.graded[w.id] === Rating.Again && <RotateCcw size={24} aria-label={t("review_again")} />}
                </li>
              ))}
            </ul>
            <p className="summary-note">{t("summary_note")}</p>
          </section>
          <div className="summary-actions">
            <button className="btn btn-primary btn-xl" onClick={done} ref={(b) => b?.focus({ preventScroll: true })}>
              {t("finish")} <ArrowRight size={20} />
            </button>
            {wrong.length > 0 && (
              <button className="btn btn-ghost" onClick={again}>
                <RotateCcw size={18} /> {t("practice_mistakes").replace("{n}", String(wrong.length))}
              </button>
            )}
            <button className="btn btn-ghost" onClick={() => shareSession(atlas, session)}>
              <Share2 size={18} /> {t("share_card")}
            </button>
            <NoteBadge compact page={t("note_src_session")} />
          </div>
        </div>
      </main>
    </div>
  );
}

/** Page-level shortcuts that ignore typing in inputs (except Enter, which forms handle) and everything while a sheet is open. */
export function useKeys(map: Record<string, () => void>) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || sheetOpen()) return;
      const t = e.target as HTMLElement;
      const typing = t.tagName === "INPUT" || t.tagName === "TEXTAREA";
      if (typing && !(e.key === "Enter" && (t as HTMLInputElement).readOnly)) return;
      if (t.tagName === "BUTTON" && (e.key === "Enter" || e.key === " ")) return;
      const fn = ref.current[e.key];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
}
