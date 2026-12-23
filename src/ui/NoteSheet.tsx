import { ChevronRight, NotebookPen, Plus, Search } from "lucide-react";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import { useAtlas } from "../atlas/context";
import { useT } from "../i18n";
import { findHeadword, makeNote, NOTE_LIMITS } from "../lib/notes";
import { openWord } from "../lib/router";
import { saveNote, useStore } from "../store/store";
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
/** One sheet for the whole app; pass null to close it. */
export function openNoteSheet(next: NoteView) {
  view = next;
  listeners.forEach((l) => l());
}
const closeNoteSheet = () => openNoteSheet(null);
const useNoteView = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => view,
  );

function openNoteCard(id: string) {
  closeNoteSheet();
  openWord(id);
}

export function NoteSheet() {
  const t = useT();
  const active = useNoteView();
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

function NoteForm({ draft: d }: { draft: NoteDraft }) {
  const t = useT();
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const [word, setWord] = useState(d.word);
  const fieldsId = useId();
  const wordRevision = useRef({ word: d.word.trim() });
  const [en, setEn] = useState(d.en ?? "");
  const [vi, setVi] = useState(d.vi ?? "");
  const [example, setExample] = useState(d.example ?? "");
  const [pos, setPos] = useState(d.pos ?? "");
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const localOxford = import.meta.env.DEV && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const lookupWord = word.trim();
  const shown = lookup?.word === lookupWord ? lookup : null;
  const runLookup = async () => {
    if (!lookupWord || lookup?.status === "loading") return;
    const pending = { word: lookupWord, status: "loading" } as const;
    const revision = wordRevision.current;
    setLookup(pending);
    const finish = (next: Lookup | null) => setLookup((current) => current === pending ? next : current);
    try {
      const response = await fetch(`/local/oxford?${new URLSearchParams({ word: lookupWord })}`, { method: "POST" });
      if (wordRevision.current !== revision) return finish(null);
      if (!response.ok) return finish({ word: lookupWord, status: response.status === 404 ? "missing" : "failed" });
      const result: LookupResult = await response.json();
      if (wordRevision.current !== revision) return finish(null);
      const { definition_en, part_of_speech } = result.oxford;
      if (!en.trim()) setEn((value) => value.trim() ? value : definition_en?.trim().slice(0, NOTE_LIMITS.en) ?? "");
      if (!vi.trim()) setVi((value) => value.trim() ? value : result.meaning_vi?.trim().slice(0, NOTE_LIMITS.vi) ?? "");
      if (!example.trim()) setExample((value) => value.trim() ? value : result.sentence?.trim().slice(0, NOTE_LIMITS.example) ?? "");
      if (!pos.trim()) setPos((value) => value.trim() ? value : part_of_speech?.trim().slice(0, NOTE_LIMITS.pos) ?? "");
      finish({ word: lookupWord, status: "ready", result });
    } catch {
      finish(wordRevision.current === revision ? { word: lookupWord, status: "failed" } : null);
    }
  };
  const ready = !!lookupWord && !!(en.trim() || vi.trim());
  const hit = findHeadword(atlas, word);
  const hasOxfordAudio = shown?.status === "ready" && Object.values(shown.result.oxford.audio_urls).some(Boolean);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    if (saveNote(makeNote(word, vi, d.ctx, d.src, pos, { en, example }), d.from)) {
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
            <input data-autofocus={!d.word ? "" : undefined} name="word" value={word} onChange={(e) => {
              const next = e.target.value.trim();
              if (next !== wordRevision.current.word) wordRevision.current = { word: next };
              setWord(e.target.value);
            }} maxLength={NOTE_LIMITS.w} lang="en" autoCapitalize="off" autoCorrect="off" spellCheck={false} required />
          </label>
          {localOxford && (
            <button type="button" className="btn btn-ghost" onClick={runLookup} disabled={!lookupWord || lookup?.status === "loading"}>
              <Search size={17} aria-hidden="true" /> Lookup
            </button>
          )}
        </div>
        {localOxford && (
          <p className={`note-lookup-status${shown?.status === "ready" ? " is-quiet" : ""}`} role="status">
            {lookup?.status === "loading" ? t("note_lookup_loading") : shown?.status === "missing" ? t("note_lookup_missing") : shown?.status === "failed" ? t("note_lookup_failed") : shown?.status === "ready" ? t("note_lookup_ready") : ""}
          </p>
        )}
        {shown?.status === "ready" && <OxfordPreview result={shown.result} />}
        {hit && (
          <p className="note-hint">
            {t("note_in_atlas")} <button type="button" className="link" onClick={() => openNoteCard(hit)}>{t("note_open_card")}</button>
          </p>
        )}
        <div className="note-field">
          <label htmlFor={`${fieldsId}-en`}>{t("note_definition")}</label>
          <textarea id={`${fieldsId}-en`} name="definition_en" aria-describedby={`${fieldsId}-hint`} data-autofocus={d.word ? "" : undefined} value={en} onChange={(e) => setEn(e.target.value)} maxLength={NOTE_LIMITS.en} rows={2} lang="en" />
        </div>
        <div className="note-field">
          <label htmlFor={`${fieldsId}-vi`}>{t("note_meaning")}</label>
          <textarea id={`${fieldsId}-vi`} name="meaning_vi" aria-describedby={`${fieldsId}-hint`} value={vi} onChange={(e) => setVi(e.target.value)} maxLength={NOTE_LIMITS.vi} rows={2} lang="vi" />
          <small id={`${fieldsId}-hint`}>{t("note_definition_required")}</small>
        </div>
        <div className="note-field">
          <label htmlFor={`${fieldsId}-example`}>{t("note_example")}</label>
          <textarea id={`${fieldsId}-example`} name="example" value={example} onChange={(e) => setExample(e.target.value)} maxLength={NOTE_LIMITS.example} rows={2} lang="en" />
        </div>
        <label className="note-field note-editor-pos">
          <span>{t("note_pos")}</span>
          <input name="part_of_speech" list={`${fieldsId}-pos`} value={pos} maxLength={NOTE_LIMITS.pos} onChange={(e) => setPos(e.target.value)} />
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
