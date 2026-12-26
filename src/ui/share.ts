import type { Atlas, Entry } from "../atlas/types";
import { tr, type TranslationKey } from "../i18n";
import { sideOf } from "../lib/text";
import { store } from "../store/store";
import { toast } from "./Toast";

export const SERIF = '"Fraunces Variable", "Songti SC", "Noto Serif SC", Georgia, serif';
export const SANS = '-apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif';

export function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export function saveFile(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const tokens = /[一-鿿]/.test(text) ? Array.from(text) : text.split(/(\s+)/);
  const lines: string[] = [];
  let line = "";
  for (const t of tokens) {
    const next = line + t;
    if (ctx.measureText(next).width > maxWidth && line.trim()) {
      lines.push(line.trim());
      line = t.trimStart();
    } else line = next;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

/** An empty picture in one colour. */
export function poster(width: number, height: number, color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}

/** Writes one line and returns how wide it is. */
export function write(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, font: string, color: string, maxWidth?: number) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y, maxWidth);
  return ctx.measureText(text).width;
}

/** The app's name and motto at the foot of a picture; `name` and `motto` are their sizes, `y` is the line of the name. */
export function sign(ctx: CanvasRenderingContext2D, { pad, y, name, motto, text, ink, muted }: { pad: number; y: number; name: number; motto: number; text: string; ink: string; muted: string }) {
  write(ctx, "Stella · IELTS", pad, y, `600 ${name}px ${SERIF}`, ink);
  ctx.font = `400 ${motto}px ${SANS}`;
  write(ctx, text, ctx.canvas.width - pad - ctx.measureText(text).width, y - 2, ctx.font, muted);
}

async function renderWordCard(atlas: Atlas, e: Entry) {
  await Promise.all([document.fonts.load(`600 120px ${SERIF}`), document.fonts.load(`italic 400 40px ${SERIF}`)]).catch(() => null);
  const { canvas, ctx } = poster(1080, 1440, "#F3ECDF");
  const pad = 72;
  const art = canvas.width - pad * 2;
  const src = atlas.img(e);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, pad, art, art * 0.78, 36);
  ctx.clip();
  ctx.fillStyle = "#EAE1D0";
  ctx.fillRect(pad, pad, art, art * 0.78);
  // Without its picture the plate stays plain.
  const img = src && (await loadImage(src).catch(() => null));
  if (img) {
    const crop = img.width * 0.78;
    ctx.drawImage(img, 0, (img.height - crop) / 2, img.width, crop, pad, pad, art, art * 0.78);
  }
  ctx.restore();

  const ink = "#1E2640";
  const zh = sideOf(store.get().settings.langPair || "en-vi") === "zh";
  let y = pad + art * 0.78 + 120;
  write(ctx, e.w, pad, y, `600 ${e.w.length > 12 ? 92 : 120}px ${SERIF}`, ink);
  y += 62;
  write(ctx, [e.uk && `${tr("accent_uk")} ${e.uk}`, e.us && e.us !== e.uk && `${tr("accent_us")} ${e.us}`].filter(Boolean).join("    "), pad, y, `400 34px ${SANS}`, "#6B6F80");
  y += 72;
  const { pos } = e.senses[0];
  write(ctx, pos, pad, y, `italic 400 38px ${SERIF}`, "#C4573A");
  const meanings = e.senses.slice(0, 2);
  write(ctx, zh ? meanings.map((s) => s.zh).join("；") : meanings.map((s) => s.vi || s.en).join("; "), pad + ctx.measureText(pos + "  ").width, y, `600 40px ${SANS}`, ink);
  y += 76;
  if (e.ex[0]) {
    ctx.font = `italic 400 36px ${SERIF}`;
    for (const line of wrap(ctx, `“${e.ex[0].en}”`, art).slice(0, 3)) {
      write(ctx, line, pad, y, ctx.font, "#3C4560");
      y += 50;
    }
    ctx.font = `400 30px ${SANS}`;
    for (const line of wrap(ctx, (zh ? e.ex[0].zh : e.ex[0].vi) || "", art).slice(0, 2)) {
      write(ctx, line, pad, y + 6, ctx.font, "#7A7C88");
      y += 44;
    }
  }
  ctx.fillStyle = "rgba(30,38,64,.14)";
  ctx.fillRect(pad, canvas.height - 120, art, 2);
  sign(ctx, { pad, y: canvas.height - 62, name: 34, motto: 26, text: tr("share_tagline"), ink, muted: "#7A7C88" });
  return canvas;
}

/** Hands a picture to the system's share sheet, or downloads it where there is none. */
export async function sharePng(canvas: HTMLCanvasElement, name: string, saved: TranslationKey, title?: string) {
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error("no blob");
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] }))
    try {
      return await navigator.share({ files: [file], title });
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // Closed by the learner. Anything else, such as a tap too long ago: download it.
    }
  saveFile(blob, name);
  toast(tr(saved), "ok");
}

export async function shareWord(atlas: Atlas, e: Entry) {
  try {
    const canvas = await renderWordCard(atlas, e);
    await sharePng(canvas, `stella-${e.id}.png`, "card_saved", e.w);
  } catch {
    toast(tr("card_failed"), "warn");
  }
}
