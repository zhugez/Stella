import { CornerDownLeft, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Atlas, WordRef } from "../atlas/types";
import { useAtlas } from "../atlas/context";
import { useT } from "../i18n";
import { openWord } from "../lib/router";
import { Illustration } from "./Illustration";
import { viText } from "../lib/text";

const lowered = new WeakMap<WordRef[], { word: string; def: string; zh: string; fr: string }[]>();
/** Every word in lower case, made once per word list: a search runs on each key press. */
function lowerCased(words: WordRef[]) {
  let list = lowered.get(words);
  if (!list) lowered.set(words, (list = words.map((w) => ({ word: w.word.toLowerCase(), def: (w.zh || "").toLowerCase(), zh: (w.zh_word || "").toLowerCase(), fr: (w.fr_word || "").toLowerCase() }))));
  return list;
}

export function searchAtlas(atlas: Atlas, raw: string, limit: number): WordRef[] {
  const q = raw.trim().toLowerCase();
  if (!q) return [];
  const hits: [number, WordRef][] = [];
  for (const [i, { word, def, zh, fr }] of lowerCased(atlas.words).entries()) {
    let score = 0;
    if (word === q || zh === q || fr === q) score = 1000;
    else if (word.startsWith(q) || zh.startsWith(q) || fr.startsWith(q)) score = 500 - word.length;
    else if (word.includes(q) || zh.includes(q) || fr.includes(q)) score = 200 - word.length;
    else if (def.includes(q)) score = 150 - Math.min(50, def.indexOf(q));
    if (score > 0) hits.push([score, atlas.words[i]]);
  }
  hits.sort((a, b) => b[0] - a[0] || a[1].order - b[1].order);
  return hits.slice(0, limit).map((h) => h[1]);
}

export function Palette({ onClose }: { onClose: () => void }) {
  const t = useT();
  const atlas = useAtlas();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const results = useMemo(() => searchAtlas(atlas, q, 30), [atlas, q]);
  const [before] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => () => before?.focus({ preventScroll: true }), [before]);
  const pick = (w: WordRef) => {
    onClose();
    openWord(w.id);
  };
  return (
    <div className="palette-root" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label={t("palette_aria")}>
        <label className="palette-input">
          <Search size={20} />
          <input
            autoFocus
            value={q}
            placeholder={t("palette_placeholder")}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.nativeEvent.isComposing) onClose();
              // The field is the only stop in here; the page behind is not one.
              if (e.key === "Tab") e.preventDefault();
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const next = Math.max(0, Math.min(results.length - 1, sel + (e.key === "ArrowDown" ? 1 : -1)));
                setSel(next);
                document.getElementById(`pal-${results[next]?.id}`)?.scrollIntoView({ block: "nearest" });
              }
              if (e.key === "Enter" && results[sel]) pick(results[sel]);
            }}
            aria-controls="palette-list"
            aria-activedescendant={results[sel] ? `pal-${results[sel].id}` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          <kbd>Esc</kbd>
        </label>
        <ul id="palette-list" className="palette-list" role="listbox">
          {results.map((w, i) => (
            <li
              key={w.id}
              id={`pal-${w.id}`}
              role="option"
              aria-selected={i === sel}
              className={i === sel ? "is-sel" : ""}
              onMouseEnter={() => setSel(i)}
              onClick={() => pick(w)}
            >
              <Illustration src={atlas.img(w, "thumb")} word={w.word} topic={w.topic} className="palette-thumb" />
              <span className="palette-word" lang="en">
                {w.word}
              </span>
              <span className="palette-zh">{viText(w)}</span>
              {i === sel && <CornerDownLeft size={15} className="palette-enter" />}
            </li>
          ))}
          {q && !results.length && <li className="palette-empty">{t("palette_empty").replace("{q}", q)}</li>}
          {!q && (
            <li className="palette-hint">
              {atlas.count.toLocaleString()} {t("words_count")} · {t("instant_search")} · <kbd>↑</kbd>
              <kbd>↓</kbd> {t("navigate")} <kbd>↵</kbd> {t("open_action")}
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
