"use client";

import { BookOpen, ChevronLeft, ChevronRight, Compass, Github, Keyboard, Moon, Newspaper, Search, Sun, User } from "lucide-react";
import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BookWorld } from "./book/BookWorld";
import { useAccountSync } from "./account/client";
import { AtlasContext, useAtlas, useEntry } from "./atlas/context";
import { loadOpenAtlas, loadPrivateAtlas } from "./atlas/data";
import type { Atlas } from "./atlas/types";
import { REPO_URL, SUPPORT_URL } from "./config";
import { play } from "./lib/audio";
import { isNoteId, withNotes } from "./lib/notes";
import { isNoel } from "./lib/noel";
import { setTheme } from "./lib/motion";
import { TITLE, wordTitle } from "./lib/route";
import { closeWord, currentLocation, go, useLocation, useRouterBridge, type Route } from "./lib/router";

import { Onboarding } from "./views/Onboarding";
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

export default function App({ children }: { children: ReactNode }) {
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [open, setOpen] = useState<Atlas | null>(null);
  const [priv, setPriv] = useState<Atlas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dataset = useStore((s) => s.settings.dataset);
  const notes = useStore((s) => s.progress.notes);
  // The atlas the pages see also answers for the learner's notes; it changes only when the notes do.
  const noted = useMemo(() => (atlas ? withNotes(atlas, notes) : null), [atlas, notes]);
  // From the rendered page, not the URL: offline, the service worker answers any URL with the home page.
  const inAtlas = useSelectedLayoutSegment() === "atlas";
  useTheme();
  const t = useT();
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (import.meta.env.PROD && "serviceWorker" in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => null);
  }, []);

  useEffect(() => {
    loadOpenAtlas().then(
      async (a) => {
        // Keep the server-rendered word on screen until its sheet can open without a spinner.
        const { word } = currentLocation();
        // A stalled request may hold the app back for 4 s at most.
        if (word) await Promise.race([a.entry(word).catch(() => null), new Promise((r) => setTimeout(r, 4000))]);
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
      <>
        {inAtlas && children}
        <div className="boot" aria-busy="true">
          <Logo />
          <span className="spinner" />
        </div>
      </>
    );
  return (
    <AtlasContext.Provider value={noted}>
      <Shell>{children}</Shell>
    </AtlasContext.Provider>
  );
}

const linkTo = (page: string, now: string) => ({ href: page === "today" ? "/" : `/${page}`, className: now === page ? "is-on" : "", "aria-current": now === page ? ("page" as const) : undefined });

function TopBar({ page: now, dark, noel, onSearch }: { page: Route["page"]; dark: boolean; noel: boolean; onSearch: () => void }) {
  const t = useT();
  const lang = useLang();
  return (
    <header className={`topbar ${noel ? "is-noel" : ""}`}>
      <Link className="topbar-logo" href="/">
        <Logo />
      </Link>
      <nav className="topnav" aria-label={t("main_navigation")}>
        {NAV_ITEMS.map(({ page, key }) => (
          <Link key={page} {...linkTo(page, now)}>
            {t(key)}
          </Link>
        ))}
      </nav>
      <div className="topbar-tools">
        <button className="search-pill" onClick={onSearch} aria-label={`${t("search_word")} ⌘K`}>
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
        <button className="icon-btn hide-sm" onClick={() => setTheme(dark ? "light" : "dark")} aria-label={dark ? t("toggle_theme_light") : t("toggle_theme_dark")}>
          {dark ? <Sun size={19} /> : <Moon size={19} />}
        </button>
        <Link className="icon-btn hide-sm" href="/about" aria-label={t("about_open_source")} title={t("about_open_source")}>
          <Github size={19} />
        </Link>
      </div>
    </header>
  );
}

function Footer() {
  const t = useT();
  return (
    <footer className="footer">
      <Logo compact />
      <p>
        {t("footer_text")} ·{" "}
        <a href={REPO_URL} target="_blank" rel="noreferrer">
          GitHub
        </a>{" "}
        · <Link href="/about">{t("about")}</Link>{" "}
        ·{" "}
        <a href={SUPPORT_URL} target="_blank" rel="noreferrer">
          {t("support")}
        </a>
      </p>
    </footer>
  );
}

function TabBar({ page: now }: { page: Route["page"] }) {
  const t = useT();
  return (
    <nav className="tabbar" aria-label={t("main_navigation")}>
      {NAV_ITEMS.map(({ page, key, icon: Icon }) => (
        <Link key={page} {...linkTo(page, now)}>
          <Icon size={22} strokeWidth={now === page ? 2.1 : 1.7} />
          <span>{t(key)}</span>
        </Link>
      ))}
    </nav>
  );
}

function Shell({ children }: { children: ReactNode }) {
  useRouterBridge();
  useAccountSync();
  const { route, word } = useLocation();
  const onboarded = useStore((s) => s.settings.onboarded);
  const theme = useStore((s) => s.settings.theme);
  const t = useT();
  const [palette, setPalette] = useState(false);
  const [splash, setSplash] = useState(shouldShowSplash);
  const focus = route.page === "learn";

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.tagName === "INPUT" || t.tagName === "TEXTAREA";
      // The word it finds would open under a note in use, and Escape would then drop both.
      const noting = !!document.querySelector(".note-editor-sheet, .notebook-sheet");
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p && !noting);
      } else if (e.key === "/" && !typing && !focus && !noting) {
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

  const noel = isNoel();

  return (
    <div className={`app ${focus ? "is-focus" : ""}`}>
      <BookWorld page={route.page} dark={dark} word={word} />
      {noel &&
        ["left", "words", "right"].map((strip) => (
          <div key={strip} className="snow" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        ))}
      {!focus && <TopBar page={route.page} dark={dark} noel={noel} onSearch={() => setPalette(true)} />}

      <main className="main" id="main">
        {children}
      </main>

      {!focus && <Footer />}

      {!focus && <SupportPrompt />}

      {!focus && <TabBar page={route.page} />}

      <WordSheet id={word} />
      <NoteSheet />
      {!focus && !palette && onboarded && !splash && <NoteBadge page={pageName} />}
      {palette && <Palette onClose={() => setPalette(false)} />}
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
    if (opened) void cue("page");
  }, [opened]);
  const { entry, error } = useEntry(id);
  const { route } = useLocation();
  const ref = id ? atlas.byId.get(id) : undefined;
  // Opening a word does not ask the server for new metadata, so the tab title follows here. After every render,
  // because Back can bring in a page that still carries the title of the word it was first loaded for.
  const title = ref && !isNoteId(ref.id) && route.page === "atlas" ? wordTitle({ ...ref, gloss: ref.zh }) : TITLE;
  useEffect(() => {
    if (document.title !== title) document.title = title;
  });
  const neighbor = useCallback(
    (d: number) => {
      if (!ref || isNoteId(ref.id)) return;
      const n = atlas.words[ref.order + d];
      if (!n) return;
      go(currentLocation().route, n.id, true);
      const { autoplay, accent } = store.get().settings;
      if (autoplay) void play(atlas.audio(n, accent), n.word, accent);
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
    // Not over a card, a note or a search in use: it would take the focus, and Escape would close both.
    const id = setInterval(() => !document.querySelector(".sheet-root, .palette-root") && setOpen(true), 12_000);
    return () => clearInterval(id);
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
