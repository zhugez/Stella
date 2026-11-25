import { BookOpen, ChevronLeft, ChevronRight, Compass, Github, Keyboard, Moon, Newspaper, Search, Sun, User } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import { AtlasContext, useAtlas, useEntry } from "./atlas/context";
import { loadOpenAtlas, loadPrivateAtlas } from "./atlas/data";
import type { Atlas } from "./atlas/types";
import { REPO_URL, SUPPORT_URL } from "./config";
import { isNoteId, withNotes } from "./lib/notes";
import { closeWord, currentLocation, go, openWord, useLocation, type Route } from "./lib/router";
import { AtlasPage } from "./pages/Atlas";

// Secondary routes stay out of the boot bundle (Atlas/Today are the entry points).
const About = lazy(() => import("./pages/About").then((m) => ({ default: m.About })));
const Learn = lazy(() => import("./pages/Learn").then((m) => ({ default: m.Learn })));
const Me = lazy(() => import("./pages/Me").then((m) => ({ default: m.Me })));
const Practice = lazy(() => import("./pages/Practice").then((m) => ({ default: m.Practice })));
const Reading = lazy(() => import("./pages/Reading").then((m) => ({ default: m.Reading })));
import { Onboarding } from "./pages/Onboarding";
import { Today } from "./pages/Today";
import { cue } from "./lib/sound";
import { store, useStore } from "./store/store";
import { EntryView } from "./ui/EntryView";
import { AmbienceController, AmbiencePicker } from "./ui/Ambience";
import { LanguagePairPicker } from "./ui/LanguagePairPicker";
import { Logo } from "./ui/Logo";
import { NoteBadge } from "./ui/NoteBadge";
import { NoteSheet } from "./ui/NoteSheet";
import { Palette } from "./ui/Palette";
import { Sheet } from "./ui/Sheet";
import { shouldShowSplash, Splash } from "./ui/Splash";
import { Toasts } from "./ui/Toast";
import { useLang, useT, type Lang } from "./i18n";

const NAV_ITEMS: { page: Route["page"]; key: "today" | "atlas" | "practice" | "reading" | "me"; icon: typeof Compass }[] = [
  { page: "today", key: "today", icon: Compass },
  { page: "atlas", key: "atlas", icon: BookOpen },
  { page: "practice", key: "practice", icon: Keyboard },
  { page: "reading", key: "reading", icon: Newspaper },
  { page: "me", key: "me", icon: User },
];

const NEXT_LANG: Record<Lang, Lang> = { vi: "en", en: "zh", zh: "vi" };

function useTheme() {
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
    const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0D1120" : "#F6F1E7");
  }, [theme]);
  return theme;
}

export default function App() {
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [open, setOpen] = useState<Atlas | null>(null);
  const [priv, setPriv] = useState<Atlas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dataset = useStore((s) => s.settings.dataset);
  const notes = useStore((s) => s.progress.notes);
  // The atlas the pages see also answers for the learner's notes; it changes only when the notes do.
  const noted = useMemo(() => (atlas ? withNotes(atlas, notes) : null), [atlas, notes]);
  useTheme();
  const t = useT();
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    loadOpenAtlas().then(
      (a) => {
        setOpen(a);
        if (import.meta.env.DEV) loadPrivateAtlas(a).then(setPriv, () => null);
      },
      (e: Error) => setError(e.message),
    );
  }, []);

  useEffect(() => {
    const next = dataset === "private" && priv ? priv : open;
    if (next && next !== atlas) {
      store.useDataset(next.id);
      setAtlas(next);
    }
  }, [dataset, open, priv, atlas]);

  if (error)
    return (
      <div className="boot">
        <Logo />
        <p>{error}</p>
        <button className="btn btn-primary" onClick={() => location.reload()}>
          {t("reload")}
        </button>
      </div>
    );
  if (!noted)
    return (
      <div className="boot" aria-busy="true">
        <Logo />
        <span className="spinner" />
      </div>
    );
  return (
    <AtlasContext.Provider value={noted}>
      <Shell privateAvailable={!!priv} />
    </AtlasContext.Provider>
  );
}

function Shell({ privateAvailable }: { privateAvailable: boolean }) {
  const { route, word } = useLocation();
  const onboarded = useStore((s) => s.settings.onboarded);
  const theme = useStore((s) => s.settings.theme);
  const lang = useLang();
  const t = useT();
  const [palette, setPalette] = useState(false);
  const [splash, setSplash] = useState(shouldShowSplash);
  const focus = route.page === "learn";

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.tagName === "INPUT" || t.tagName === "TEXTAREA";
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (e.key === "/" && !typing && !focus) {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [focus]);

  const previousPage = useRef(route.page);
  useEffect(() => {
    if (previousPage.current !== route.page && !word) window.scrollTo({ top: 0 });
    previousPage.current = route.page;
  }, [route.page, word]);

  const pageName = t(NAV_ITEMS.find((n) => n.page === route.page)?.key ?? "about");
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);

  return (
    <div className={`app ${focus ? "is-focus" : ""}`}>
      {!focus && (
        <header className="topbar">
          <a className="topbar-logo" href="#/">
            <Logo />
          </a>
          <nav className="topnav" aria-label={t("main_navigation")}>
            {NAV_ITEMS.map(({ page, key }) => (
              <a key={page} href={page === "today" ? "#/" : `#/${page}`} className={route.page === page ? "is-on" : ""} aria-current={route.page === page ? "page" : undefined}>
                {t(key)}
              </a>
            ))}
          </nav>
          <div className="topbar-tools">
            <button className="search-pill" onClick={() => setPalette(true)} aria-label={`${t("search_word")} ⌘K`}>
              <Search size={17} />
              <span>{t("search_word")}</span>
              <kbd aria-hidden="true">⌘K</kbd>
            </button>
            <AmbiencePicker />
            <LanguagePairPicker />
            <button
              className="icon-btn"
              onClick={() => store.settings({ lang: NEXT_LANG[lang] })}
              title="Ngôn ngữ giao diện · Interface language · 界面语言"
              aria-label={`${t("interface_language")}: ${lang.toUpperCase()}`}
              style={{ fontWeight: 600, fontSize: "0.82rem" }}
            >
              {lang.toUpperCase()}
            </button>
            <button className="icon-btn hide-sm" onClick={() => store.settings({ theme: dark ? "light" : "dark" })} aria-label={dark ? t("toggle_theme_light") : t("toggle_theme_dark")}>
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
            <a className="icon-btn hide-sm" href="#/about" aria-label={t("about_open_source")} title={t("about_open_source")}>
              <Github size={19} />
            </a>
          </div>
        </header>
      )}

      <main className="main" id="main">
        <Suspense fallback={null}>
          {route.page === "today" && <Today />}
          {route.page === "atlas" && <AtlasPage route={route} />}
          {route.page === "learn" && <Learn />}
          {route.page === "practice" && <Practice />}
          {route.page === "reading" && <Reading />}
          {route.page === "me" && <Me privateAvailable={privateAvailable} />}
          {route.page === "about" && <About />}
        </Suspense>
      </main>

      {!focus && (
        <footer className="footer">
          <Logo compact />
          <p>
            {t("footer_text")} ·{" "}
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              GitHub
            </a>{" "}
            · <a href="#/about">{t("about")}</a>{" "}
            ·{" "}
            <a href={SUPPORT_URL} target="_blank" rel="noreferrer">
              {t("support")}
            </a>
          </p>
        </footer>
      )}

      {!focus && <SupportPrompt />}

      {!focus && (
        <nav className="tabbar" aria-label={t("main_navigation")}>
          {NAV_ITEMS.map(({ page, key, icon: Icon }) => (
            <a key={page} href={page === "today" ? "#/" : `#/${page}`} className={route.page === page ? "is-on" : ""} aria-current={route.page === page ? "page" : undefined}>
              <Icon size={22} strokeWidth={route.page === page ? 2.1 : 1.7} />
              <span>{t(key)}</span>
            </a>
          ))}
        </nav>
      )}

      <WordSheet id={word} />
      <NoteSheet />
      {!focus && !palette && onboarded && !splash && <NoteBadge page={pageName} />}
      <Palette open={palette} onClose={() => setPalette(false)} />
      {!onboarded && route.page !== "about" && !splash && <Onboarding />}
      {splash && <Splash onDone={() => setSplash(false)} />}
      <Toasts />
      <AmbienceController />
    </div>
  );
}

function WordSheet({ id }: { id: string | null }) {
  const t = useT();
  const atlas = useAtlas();
  const opened = id !== null;
  useEffect(() => {
    if (opened && store.get().settings.sfx) void cue("page");
  }, [opened]);
  const { entry, error } = useEntry(id);
  const ref = id ? atlas.byId.get(id) : undefined;
  const neighbor = useCallback(
    (d: number) => {
      if (!ref || isNoteId(ref.id)) return;
      const n = atlas.words[ref.order + d];
      if (n) go(currentLocation().route, n.id, true);
    },
    [atlas, ref],
  );
  useEffect(() => {
    if (!id) return;
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      if (e.key === "ArrowLeft") neighbor(-1);
      if (e.key === "ArrowRight") neighbor(1);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [id, neighbor]);
  return (
    <Sheet open={!!id} onClose={closeWord} label={ref ? t("word_entry").replace("{word}", ref.word) : t("entry")} className={id && isNoteId(id) ? "note-paper note-detail-sheet" : undefined} wide>
      {entry ? (
        <EntryView key={entry.id} entry={entry} />
      ) : error ? (
        <p className="sheet-error">{error}</p>
      ) : (
        <span className="spinner" />
      )}
      {ref && !isNoteId(ref.id) && (
        <nav className="sheet-nav" aria-label={t("browse_words")}>
          <button className="icon-btn" onClick={() => neighbor(-1)} disabled={ref.order === 0} aria-label={t("previous_word")}>
            <ChevronLeft size={20} />
          </button>
          <span>
            {(ref.order + 1).toLocaleString()} / {atlas.count.toLocaleString()}
          </span>
          <button className="icon-btn" onClick={() => neighbor(1)} disabled={ref.order >= atlas.count - 1} aria-label={t("next_word")}>
            <ChevronRight size={20} />
          </button>
        </nav>
      )}
    </Sheet>
  );
}

export { openWord };

/**
 * One-time Ko-fi prompt. Skipped during onboarding, focus mode, and after dismissal.
 * ponytail: fires 12s after landing on Today, once ever — no A/B, no frequency cap knobs.
 */
function SupportPrompt() {
  const t = useT();
  const { onboarded, supportPrompted } = useStore((s) => s.settings);
  const { route } = useLocation();
  const page = route.page;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!onboarded || supportPrompted || page !== "today") return;
    const id = setTimeout(() => setOpen(true), 12_000);
    return () => clearTimeout(id);
  }, [onboarded, supportPrompted, page]);

  const dismiss = useCallback(() => {
    setOpen(false);
    store.settings({ supportPrompted: true });
  }, []);

  if (!open) return null;
  return (
    <Sheet open onClose={dismiss} label={t("support_title")}>
      <p className="eyebrow">{t("support_title")}</p>
      <p className="lede">{t("support_body")}</p>
      <div className="about-actions">
        <a className="btn btn-primary" href={SUPPORT_URL} target="_blank" rel="noreferrer" onClick={dismiss}>
          {t("support_cta")}
        </a>
        <button className="btn btn-ghost" onClick={dismiss}>
          {t("support_later")}
        </button>
      </div>
    </Sheet>
  );
}
