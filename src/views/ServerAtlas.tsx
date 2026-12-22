"use client";
import { ChevronLeft, ChevronRight, Lightbulb } from "lucide-react";
import { useContext, type ReactNode } from "react";
import { AtlasContext } from "../atlas/context";
import type { atlasSample, RelatedWord, WordPageData } from "../atlas/server";
import { useServerT, type TranslationKey } from "../i18n";
import { href } from "../lib/router";
import { splitPair } from "../lib/text";
import { Highlight } from "../ui/EntryView";
import { Logo } from "../ui/Logo";

// The Atlas as server HTML: what crawlers, readers without JavaScript and everyone still loading the
// index see. App renders it until the atlas is ready; then the live Atlas and word sheet replace it.
// Links are plain anchors because the client router has nothing to show before that.

const wordHref = (id: string) => href({ page: "atlas" }, id);

function Frame({ children }: { children: ReactNode }) {
  const { t, lang } = useServerT();
  if (useContext(AtlasContext)) return null;
  return (
    <div className="seo-page" lang={lang}>
      <header className="topbar">
        <a className="topbar-logo" href="/">
          <Logo />
        </a>
        <a className="link" href="/atlas">
          {t("atlas")}
        </a>
      </header>
      <main className="page">{children}</main>
    </div>
  );
}

function Related({ title, words }: { title: string; words: RelatedWord[] }) {
  if (!words.length) return null;
  return (
    <div>
      <h2 className="eyebrow">{title}</h2>
      <p lang="en">
        {words.map((w) =>
          w.id ? (
            <a key={w.label} className="link" href={wordHref(w.id)}>
              {w.label}
            </a>
          ) : (
            <span key={w.label}>{w.label}</span>
          ),
        )}
      </p>
    </div>
  );
}

export function ServerWord({ data: w }: { data: WordPageData }) {
  const { t } = useServerT();
  return (
    <Frame>
      <article className="entry entry-detail">
        <div className="entry-art">
          {w.img && (
            <figure className="illo is-loaded">
              <img src={w.img} alt={t("illustration_alt").replace("{word}", w.word)} fetchPriority="high" />
            </figure>
          )}
        </div>
        <div className="entry-body">
          <div className="entry-tags">
            <span className={`chip chip-level lv-${w.cefr}`}>{w.cefr}</span>
            <span className="chip">{t(`topic_${w.topic}` as TranslationKey)}</span>
          </div>
          <h1 className="headword" lang="en">
            {w.word}
          </h1>
          {w.gloss && (
            <p className="entry-gloss" lang="vi">
              {w.gloss}
            </p>
          )}
          <p className="seo-ipa">
            {w.us && w.us !== w.uk ? (
              <>
                {t("accent_uk")} <span className="ipa">{w.uk}</span> {t("accent_us")} <span className="ipa">{w.us}</span>
              </>
            ) : (
              <span className="ipa">{w.uk}</span>
            )}
          </p>
          <ol className="senses">
            {w.senses.map((s, i) => (
              <li key={i}>
                <span className="pos">{s.pos}</span>
                <span className="zh">
                  <b lang="vi">{s.vi}</b>{" "}
                  {s.en && (
                    <span className="en" lang="en">
                      ({s.en})
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ol>
          {w.ex.length > 0 && (
            <section className="block">
              <h2 className="eyebrow">{t("examples")}</h2>
              <ul className="examples">
                {w.ex.map((x, i) => (
                  <li key={i}>
                    <p className="ex-en" lang="en">
                      <Highlight text={x.en} word={w.word} />
                    </p>
                    <p className="ex-zh" lang="vi">
                      {x.vi}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {w.col.length > 0 && (
            <section className="block">
              <h2 className="eyebrow">{t("collocations")}</h2>
              <ul className="collocations">
                {w.col.map((c) => {
                  const { en, vi } = splitPair(c);
                  return (
                    <li key={c}>
                      <span lang="en">{en}</span>
                      {vi && <small lang="vi">{vi}</small>}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {w.fam.length + w.syn.length + w.ant.length > 0 && (
            <section className="block relations">
              <Related title={t("word_family")} words={w.fam} />
              <Related title={t("synonyms")} words={w.syn} />
              <Related title={t("antonyms")} words={w.ant} />
            </section>
          )}
          {w.tip && (
            <aside className="tip">
              <Lightbulb size={17} strokeWidth={1.8} />
              <p lang="vi">{w.tip}</p>
            </aside>
          )}
          {w.note && (
            <p className="usage-note">
              {t("usage_note")}: {w.note}
            </p>
          )}
        </div>
      </article>
      <nav className="seo-nav" aria-label={t("browse_words")}>
        {w.prev && (
          <a className="link" rel="prev" href={wordHref(w.prev.id!)} aria-label={`${t("previous_word")}: ${w.prev.label}`}>
            <ChevronLeft size={18} />
            {w.prev.label}
          </a>
        )}
        {w.next && (
          <a className="link" rel="next" href={wordHref(w.next.id!)} aria-label={`${t("next_word")}: ${w.next.label}`}>
            {w.next.label}
            <ChevronRight size={18} />
          </a>
        )}
      </nav>
    </Frame>
  );
}

export function ServerAtlas({ sample }: { sample: ReturnType<typeof atlasSample> }) {
  const { t } = useServerT();
  return (
    <Frame>
      <header className="atlas-head">
        <div>
          <p className="eyebrow">{t("atlas_eyebrow").replace("{n}", sample.count.toLocaleString("en-US"))}</p>
          <h1 className="display">{t("atlas_title")}</h1>
          <p className="lede">
            {t("atlas_subtitle").replace("{examples}", sample.examples.toLocaleString("en-US")).replace("{topics}", String(sample.topics))}
          </p>
        </div>
      </header>
      <p className="muted">{t("seo_sample")}</p>
      <p className="seo-words" lang="en">
        {sample.words.map((w) => (
          <a key={w.id} className="chip-btn" href={wordHref(w.id)}>
            {w.label}
          </a>
        ))}
      </p>
    </Frame>
  );
}
