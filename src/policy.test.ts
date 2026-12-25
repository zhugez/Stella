import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { vi } from "./i18n/vi";
import { href, parse } from "./lib/route";

const read = (file: string) => readFileSync(file, "utf8");
const tracked = (...globs: string[]) =>
  execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...globs], { encoding: "utf8" }).split("\0").filter((f) => f && existsSync(f));
const source = tracked("src/*.ts", "src/*.tsx", "worker/*.ts").filter((f) => !f.endsWith(".test.ts"));

test("no new runtime dependency: state and UI stay on plain React", () => {
  assert.deepEqual(Object.keys(JSON.parse(read("package.json")).dependencies).sort(), [
    "@fontsource-variable/fraunces", "@vinext/cloudflare", "lucide-react", "react", "react-dom", "ts-fsrs",
  ]);
});

test("the app contacts no third party but Google, for signing in, and bundles no credentials", () => {
  const hosts = new Set(["stella.lyngocvu.tech", "github.com", "raw.githubusercontent.com", "ko-fi.com", "www.w3.org", "schema.org"]);
  const google: Record<string, string[]> = { "src/ui/Account.tsx": ["accounts.google.com"], "src/account/server.ts": ["accounts.google.com", "www.googleapis.com"] };
  for (const file of source) {
    const text = read(file);
    for (const [, host] of text.matchAll(/(?:https?|wss?):\/\/([a-z0-9.-]+)/gi)) assert.ok(hosts.has(host) || google[file]?.includes(host), `${file}: ${host}`);
    assert.doesNotMatch(text, /GOCSPX-/, file);
    assert.doesNotMatch(text, /sendBeacon|import\.meta\.env\.VITE_/, file);
  }
});

test("Vietnamese copy avoids stock AI phrases", () => {
  const banned = /mở kh(?:óa|oá)|đào sâu|bức tranh tổng thể|điều đáng lưu ý là|cực kỳ quan trọng|then chốt|trong thế giới ngày nay|hơn nữa|ngoài ra|bên cạnh đó/i;
  for (const [key, text] of Object.entries(vi)) assert.doesNotMatch(text.normalize("NFC"), banned, key);
});

test("relative links in Markdown resolve", () => {
  for (const file of tracked("*.md", ":!data/reading")) {
    const text = read(file).replace(/```[\s\S]*?```/g, "");
    for (const m of text.matchAll(/\]\(([^)\s]+)\)|(?:src|href)="([^"]+)"/g)) {
      const target = (m[1] ?? m[2]).split("#")[0];
      if (target && !/^[a-z]+:/i.test(target)) assert.ok(existsSync(path.join(path.dirname(file), target)), `${file}: ${target}`);
    }
  }
});

test("llms.txt links to pages that exist", () => {
  const links = [...read("public/llms.txt").matchAll(/\]\((https:[^)]+)\)/g)].map((m) => new URL(m[1]));
  assert.ok(links.length);
  for (const url of links) {
    assert.equal(url.hash, "", url.href);
    assert.equal(href(parse(url.pathname, url.search).route), url.pathname, url.href);
  }
});

test("README figures match the dataset", () => {
  const index = JSON.parse(read("public/atlas/index.json"));
  const entries = readdirSync("public/atlas/entries").flatMap((f) => JSON.parse(read(`public/atlas/entries/${f}`)) as { col: string[] }[]);
  const clips = ["uk", "us", "ex", "ex2"].reduce((n, d) => n + readdirSync(`public/atlas/audio/${d}`).length, 0);
  const levels = index.cefr.map((name: string, i: number) => [name, index.words.filter((w: unknown[]) => w[4] === i).length]);
  for (const [file, locale] of [["README.md", "en-US"], ["README.vi.md", "de-DE"]] as const) {
    const text = read(file);
    const n = (x: number) => x.toLocaleString(locale);
    for (const x of [index.count, entries.reduce((sum, e) => sum + e.col.length, 0), clips]) assert.ok(text.includes(n(x)), `${file}: ${n(x)}`);
    assert.ok(text.includes(levels.map(([name, x]: [string, number]) => `${name} (${n(x)})`).join(" · ")), `${file}: CEFR counts`);
  }
});

test("text colours keep 4.5:1 contrast on every surface, light and dark", () => {
  const css = read("src/styles/app.css");
  const block = (selector: string) => {
    const start = css.indexOf(`${selector} {`);
    assert.ok(start >= 0, selector);
    return Object.fromEntries([...css.slice(start, css.indexOf("}", start)).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]]));
  };
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const light = block(":root");
  for (const theme of [light, { ...light, ...block(':root[data-theme="dark"]') }]) {
    for (const ink of ["ink", "ink-2", "ink-3", "terra-ink", "sage-ink", "sky-ink"])
      for (const surface of ["paper", "card"]) {
        const [a, b] = [luminance(theme[ink]), luminance(theme[surface])];
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        assert.ok(ratio >= 4.5, `${ink} ${theme[ink]} on ${surface} ${theme[surface]}: ${ratio.toFixed(2)}`);
      }
  }
});

test("the English and Vietnamese manuscripts stay parallel", () => {
  const shape = (lang: string) => {
    const tex = read(`docs/research/ieee-cefr-ielts/stella_ieee_${lang}.tex`);
    const cites = [...tex.matchAll(/\\cite\{([^}]*)\}/g)].flatMap((m) => m[1].split(",").map((s) => s.trim()));
    return { blocks: ["\\section", "\\begin{table", "\\begin{equation"].map((s) => tex.split(s).length - 1), cites: [...new Set(cites)] };
  };
  assert.deepEqual(shape("vi"), shape("en"));
});
