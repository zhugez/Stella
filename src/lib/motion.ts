import { flushSync } from "react-dom";
import { store, type Settings } from "../store/store";

type VTDocument = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Run a DOM-changing update inside a View Transition when the browser supports it. */
export function transition(update: () => void) {
  const d = document as VTDocument;
  if (!d.startViewTransition || reduced()) {
    update();
    return;
  }
  return d.startViewTransition(() => flushSync(update));
}

/** Change the theme: night or day sweeps over the page while the sun sets or rises in the book behind it. */
export function setTheme(theme: Settings["theme"]) {
  const root = document.documentElement;
  root.classList.add("theme-turn");
  const turn = transition(() => store.settings({ theme }));
  if (turn) void turn.finished.finally(() => root.classList.remove("theme-turn"));
  else root.classList.remove("theme-turn");
}

/** Morph an element (e.g. a gallery tile's illustration) into the word card. */
export function morphFrom(el: HTMLElement | null | undefined, update: () => void) {
  const d = document as VTDocument;
  if (!el || !d.startViewTransition || reduced()) {
    update();
    return;
  }
  el.style.viewTransitionName = "word-art";
  const t = d.startViewTransition(() => {
    el.style.viewTransitionName = "";
    flushSync(update);
  });
  t.finished.finally(() => (el.style.viewTransitionName = ""));
}
