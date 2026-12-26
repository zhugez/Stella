import { ChevronRight, NotebookPen, Plus, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useAtlas } from "../atlas/context";
import { tr, useT, type TranslationKey } from "../i18n";
import { findHeadword, makeNote, NOTE_LIMITS, NOTE_MAX, noteId } from "../lib/notes";
import { coverWithNote, currentLocation, go, uncover } from "../lib/router";
import { deleteNote, saveNote, store, useStore, type Note } from "../store/store";
import { Highlight } from "./EntryView";
import { Sheet } from "./Sheet";
import { Speak } from "./Speak";
import { toast } from "./Toast";

/** What the sheet starts with; `from` is the id of the note being edited. */
export interface NoteDraft {
  word: string;
  vi?: string;
  en?: string;
  example?: string;
  pos?: string;
  ctx?: string;
  src?: string;
  from?: string;
}

const POS = ["n.", "v.", "adj.", "adv.", "phr."];

type NoteView = NoteDraft | { opener: HTMLButtonElement } | null;
let view: NoteView = null;
const listeners = new Set<() => void>();
const show = (next: NoteView) => {
  view = next;
  listeners.forEach((l) => l());
};
/** One sheet for the whole app. It never lies over a word card, but Back returns to the card. */
export function openNoteSheet(next: NonNullable<NoteView>) {
  if (!view) coverWithNote();
  show(next);
}
export const editNote = (n: Note) => openNoteSheet({ ...n, word: n.w, from: n.id });
/** Opens the form for a word met in a text, with what the learner has already written about it. */
export function noteWord(word: string, ctx: string, src?: string) {
  const old = store.get().progress.notes.find((n) => n.id === noteId(word));
  openNoteSheet({ word, vi: old?.vi, en: old?.en, example: old?.example, pos: old?.pos, ctx, src, from: old?.id });
}
/** Asks first. False if the note stays. */
export function removeNote(id: string) {
  if (!confirm(tr("note_delete_confirm"))) return false;
  const gone = deleteNote(id);
  if (!gone) toast(tr("drill_finish_first"), "warn");
  return gone;
}
function closeNoteSheet() {
  show(null);
  if (history.state?.note) uncover();
}
const useNoteView = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => view,
  );

/** The card takes the place of the sheet. */
function openNoteCard(id: string) {
  show(null);
  go(currentLocation().route, id, true);
}

export function NoteSheet() {
  const t = useT();
  const active = useNoteView();
  useEffect(() => {
    const back = () => show(null);
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const notebook = active && "opener" in active;
  return (
    <Sheet key={notebook ? "notebook" : "form"} open={!!active} onClose={closeNoteSheet} label={t(notebook ? "notebook" : "note_title")} className={notebook ? "note-paper notebook-sheet" : "note-paper note-editor-sheet"} returnFocus={notebook ? active.opener : undefined}>
      {notebook ? <Notebook /> : active && <NoteForm key={`${active.from}|${active.word}|${active.ctx}`} draft={active} />}
    </Sheet>
  );
}

function Notebook() {
  const t = useT();
  const notes = useStore((s) => s.progress.notes);
  return (
    <section className="notebook">
      <div className="nb-left">
        <span className="nb-cover" aria-hidden="true"><NotebookPen size={54} strokeWidth={1.2} /></span>
        <span className="book-ribbon" aria-hidden="true"><NotebookPen size={22} strokeWidth={1.7} /></span>
        <h2>{t("notebook")}</h2>
        <p>{notes.length ? t(notes.length === 1 ? "notebook_count_one" : "notebook_count").replace("{n}", notes.length.toLocaleString()) : t("notebook_empty")}</p>
        <button type="button" className="btn btn-primary" onClick={() => openNoteSheet({ word: "" })}>
          <Plus size={18} aria-hidden="true" /> {t("note_add")}
        </button>
        <img className="nb-popup" src={`${import.meta.env.BASE_URL}brand/book/inkwell.webp`} alt="" />
      </div>
      <div className="nb-right">
        {notes.length > 0 && (
          <ul className="notebook-list" role="list">
            {[...notes].sort((a, b) => b.added - a.added).map((note, i) => (
              <li key={note.id} style={{ "--i": Math.min(i, 9) } as React.CSSProperties}>
                <button type="button" onClick={() => openNoteCard(note.id)}>
                  <span className="notebook-word">
                    <b lang="en">{note.w}</b>
                    <small lang={note.vi ? "vi" : "en"}>{note.pos && <i>{note.pos} </i>}{note.vi || note.en}</small>
                  </span>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

type LookupResult = {
  meaning_vi?: string;
  oxford: {
    url: string;
    definition_en: string | null;
    part_of_speech: string | null;
    ipa_uk: string | null;
    ipa_us: string | null;
    audio_urls: { uk: string | null; us: string | null };
  };
  sentence?: string;
};

type Lookup = { word: string } & (
  | { status: "loading" | "missing" | "failed" }
  | { status: "ready"; result: LookupResult }
);

function OxfordPreview({ result }: { result: LookupResult }) {
  const t = useT();
  const { oxford } = result;
  return (
    <section className="note-lookup-preview" aria-label={t("note_lookup_preview")}>
      <div className="note-lookup-head">
        <a className="link" href={oxford.url} target="_blank" rel="noreferrer">Oxford Learner’s Dictionaries</a>
      </div>
      <div className="note-lookup-audio">
        {(["uk", "us"] as const).map((accent) => {
          const url = oxford.audio_urls[accent];
          const ipa = oxford[`ipa_${accent}`];
          const label = t(`accent_${accent}`);
          const caption = [label, ipa].filter(Boolean).join(" ");
          if (url) return <Speak key={accent} url={url} text={caption} accent={accent} size="sm" label={caption} recordedOnly />;
          return ipa && <small key={accent}>{caption}</small>;
        })}
      </div>
    </section>
  );
}

type Fields = Record<"en" | "vi" | "example" | "pos", string>;

/** Asks the local Oxford service about a word and fills in what the learner has left empty. */
function useLookup(word: string, fields: Fields, fill: (change: (now: Fields) => Fields) => void) {
  const [lookup, setLookup] = useState<Lookup | null>(null);
  // A new object for every change of the word, so an answer that comes too late is recognised even if the word is back.
  const revision = useRef({ word });
  if (revision.current.word !== word) revision.current = { word };
  const run = async () => {
    if (!word || lookup?.status === "loading") return;
    const pending = { word, status: "loading" } as const;
    const asked = revision.current;
    setLookup(pending);
    const finish = (next: Lookup) => {
      const answer = revision.current === asked ? next : null;
      setLookup((current) => (current === pending ? answer : current));
    };
    try {
      const response = await fetch(`/local/oxford?${new URLSearchParams({ word })}`, { method: "POST" });
      if (!response.ok) return finish({ word, status: response.status === 404 ? "missing" : "failed" });
      const result: LookupResult = await response.json();
      const found = { en: result.oxford.definition_en, vi: result.meaning_vi, example: result.sentence, pos: result.oxford.part_of_speech };
      if (revision.current === asked)
        fill((now) => {
          const next = { ...now };
          for (const k of Object.keys(now) as (keyof Fields)[]) if (!fields[k].trim() && !now[k].trim()) next[k] = found[k]?.trim().slice(0, NOTE_LIMITS[k]) ?? "";
          return next;
        });
      finish({ word, status: "ready", result });
    } catch {
      finish({ word, status: "failed" });
    }
  };
  return { shown: lookup?.word === word ? lookup : null, loading: lookup?.status === "loading", run };
}

function NoteForm({ draft: d }: { draft: NoteDraft }) {
  const t = useT();
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const [word, setWord] = useState(d.word);
  const [fields, setFields] = useState<Fields>({ en: d.en ?? "", vi: d.vi ?? "", example: d.example ?? "", pos: d.pos ?? "" });
  const fieldsId = useId();
  const localOxford = import.meta.env.DEV && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const lookupWord = word.trim();
  const { shown, loading, run } = useLookup(lookupWord, fields, setFields);
  const state = loading ? "loading" : shown?.status;
  const ready = !!lookupWord && !!(fields.en.trim() || fields.vi.trim());
  const hit = findHeadword(atlas, word);
  const hasOxfordAudio = shown?.status === "ready" && Object.values(shown.result.oxford.audio_urls).some(Boolean);
  const input = (key: keyof Fields) => ({ value: fields[key], maxLength: NOTE_LIMITS[key], onChange: (e: { target: { value: string } }) => setFields((now) => ({ ...now, [key]: e.target.value })) });
  const area = (key: keyof Fields, name: string, label: TranslationKey, lang: string, props: object = {}, hint?: ReactNode) => (
    <div className="note-field">
      <label htmlFor={`${fieldsId}-${key}`}>{t(label)}</label>
      <textarea id={`${fieldsId}-${key}`} name={name} {...props} {...input(key)} rows={2} lang={lang} />
      {hint}
    </div>
  );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const note = makeNote(word, fields.vi, d.ctx, d.src, fields.pos, fields);
    const { notes } = store.get().progress;
    const taken = note.id !== d.from && notes.some((n) => n.id === note.id);
    if (taken && !confirm(t("note_replace_confirm"))) return;
    if (!d.from && !taken && notes.length >= NOTE_MAX) return toast(t("note_limit").replace("{n}", NOTE_MAX.toLocaleString()), "warn");
    if (saveNote(note, d.from)) {
      closeNoteSheet();
      toast(t("note_saved"), "ok");
    } else toast(t("drill_finish_first"), "warn");
  };

  return (
    <form className="note-form" aria-labelledby={`${fieldsId}-title`} onSubmit={submit}>
      <header className="note-editor-head">
        <span className="book-ribbon" aria-hidden="true"><NotebookPen size={20} strokeWidth={1.7} /></span>
        <h2 id={`${fieldsId}-title`}>{t("note_title")}</h2>
      </header>
      <div className="note-editor-body">
        <div className="note-word-row">
          <label className="note-field">
            <span>{t("note_word")}</span>
            <input data-autofocus={!d.word ? "" : undefined} name="word" value={word} onChange={(e) => setWord(e.target.value)} maxLength={NOTE_LIMITS.w} lang="en" autoCapitalize="off" autoCorrect="off" spellCheck={false} required />
          </label>
          {localOxford && (
            <button type="button" className="btn btn-ghost" onClick={run} disabled={!lookupWord || loading}>
              <Search size={17} aria-hidden="true" /> Lookup
            </button>
          )}
        </div>
        {localOxford && (
          <p className={`note-lookup-status${shown?.status === "ready" ? " is-quiet" : ""}`} role="status">
            {state && t(`note_lookup_${state}`)}
          </p>
        )}
        {shown?.status === "ready" && <OxfordPreview result={shown.result} />}
        {hit && (
          <p className="note-hint">
            {t("note_in_atlas")} <button type="button" className="link" onClick={() => openNoteCard(hit)}>{t("note_open_card")}</button>
          </p>
        )}
        {area("en", "definition_en", "note_definition", "en", { "aria-describedby": `${fieldsId}-hint`, "data-autofocus": d.word ? "" : undefined })}
        {area("vi", "meaning_vi", "note_meaning", "vi", { "aria-describedby": `${fieldsId}-hint` }, <small id={`${fieldsId}-hint`}>{t("note_definition_required")}</small>)}
        {area("example", "example", "note_example", "en")}
        <label className="note-field note-editor-pos">
          <span>{t("note_pos")}</span>
          <input name="part_of_speech" list={`${fieldsId}-pos`} {...input("pos")} />
          <datalist id={`${fieldsId}-pos`}>
            {POS.map((p) => <option key={p} value={p} />)}
          </datalist>
        </label>
        {d.ctx && (
          <div className="note-field">
            <span>{t("note_source")}</span>
            <p className="note-source" lang="en">
              {word.trim() ? <Highlight text={d.ctx} word={word} /> : d.ctx}
            </p>
          </div>
        )}
      </div>
      <footer className="note-actions">
        {!hasOxfordAudio && lookupWord && (
          <Speak url={null} text={lookupWord} accent={accent} size="sm" label={<span>{t("note_device_voice")}</span>} />
        )}
        <button type="submit" className="btn btn-primary" disabled={!ready}>
          {t("note_save")}
        </button>
      </footer>
    </form>
  );
}
