import { NotebookPen } from "lucide-react";
import { useEffect, useRef } from "react";
import { useT } from "../i18n";
import { selectionSentence, selectionWord, unlearnedCount } from "../lib/notes";
import { closeWord, useLocation } from "../lib/router";
import { useStore } from "../store/store";
import { noteWord, openNoteSheet } from "./NoteSheet";
import { sheetOpen } from "./Sheet";

/** A selection read from the page: pressing the badge can clear it, so it is captured beforehand. */
interface Picked {
  word: string;
  ctx: string;
  /** Title of the reading passage the selection is in. */
  title?: string;
  at: number;
}

const REMEMBER_MS = 10_000;
const BLOCK = "p, li, blockquote, h1, h2, h3, h4, h5, h6, td, dd, figcaption";

function readSelection(): Picked | null {
  const active = document.activeElement;
  // First, because asking for the selection makes the browser lay the page out, and typing moves it on every key.
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return null;
  const sel = getSelection();
  if (!sel?.rangeCount || sel.isCollapsed) return null;
  const word = selectionWord(sel.toString());
  if (!word) return null;
  const range = sel.getRangeAt(0);
  const start = range.startContainer;
  const el = start instanceof Element ? start : start.parentElement;
  const block = el?.closest(BLOCK) ?? el;
  if (!block) return null;
  const before = document.createRange();
  before.selectNodeContents(block);
  before.setEnd(start, range.startOffset);
  const title = block.closest(".passage")?.querySelector("h2")?.textContent?.trim();
  return { word, ctx: selectionSentence(block.textContent ?? "", before.toString().length), title: title || undefined, at: Date.now() };
}

/** Shift+N, unless something is being typed. `run` says whether it took the key. */
function useNoteKey(run: () => boolean) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.key.toLowerCase() !== "n") return;
      const target = e.target as HTMLElement;
      if (!target.isContentEditable && !target.closest("input, textarea, select") && run()) e.preventDefault();
    };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  });
}

/** The selected phrase, also for a few seconds after a click has cleared it, but not on the next page. */
function useSelection(page: unknown) {
  const remembered = useRef<Picked | null>(null);
  useEffect(() => {
    remembered.current = null;
  }, [page]);

  useEffect(() => {
    const keep = () => {
      const picked = readSelection();
      if (picked) remembered.current = picked;
    };
    document.addEventListener("selectionchange", keep);
    return () => document.removeEventListener("selectionchange", keep);
  }, []);

  const grab = () => {
    const old = remembered.current;
    return readSelection() ?? (old && Date.now() - old.at < REMEMBER_MS ? old : null);
  };
  return { remembered, grab };
}

/** Opens the notebook or, when text is selected, the prefilled note form. `page` names where the learner is.
 * `compact` is the header button used inside a learning session; `disabled` keeps its slot but hides it and its shortcut. */
export function NoteBadge({ page, compact = false, disabled = false }: { page: string; compact?: boolean; disabled?: boolean }) {
  const t = useT();
  const loc = useLocation();
  const count = useStore((s) => unlearnedCount(s.progress.notes, s.progress.cards));
  const button = useRef<HTMLButtonElement>(null);
  const { remembered, grab } = useSelection(loc);
  const grabbed = useRef<Picked | null>(null);

  const open = (picked: Picked | null) => {
    remembered.current = null;
    // A word card and the note sheet never stack, as when a note is edited from its card.
    if (loc.word) closeWord();
    if (!picked) {
      if (button.current) openNoteSheet({ opener: button.current });
      return;
    }
    noteWord(picked.word, picked.ctx, picked.title ?? page);
  };

  useNoteKey(() => {
    // The badge is hidden under other sheets; the shortcut follows it. The compact one stays visible there, so it checks the sheet itself.
    if (!button.current?.checkVisibility() || button.current.disabled || (compact && sheetOpen())) return false;
    open(grab());
    return true;
  });

  return (
    <button
      ref={button}
      type="button"
      className={compact ? "icon-btn note-badge-compact" : "note-badge"}
      aria-label={t("note_badge")}
      title={compact ? t("note_badge") : undefined}
      disabled={disabled}
      onPointerDown={() => (grabbed.current = grab())}
      // detail 0: activated from the keyboard, no pointerdown came first.
      onClick={(e) => {
        open(e.detail ? (grabbed.current ?? grab()) : grab());
        grabbed.current = null;
      }}
    >
      {compact ? <NotebookPen size={22} aria-hidden="true" /> : <span className="note-badge-cover" aria-hidden="true"><NotebookPen size={21} /></span>}
      {count > 0 && (
        <span className="note-badge-count" aria-hidden="true">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </button>
  );
}
