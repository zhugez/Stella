import { tr } from "../i18n";
import { toast } from "../ui/Toast";

const SERIF = '"Fraunces Variable", "Songti SC", "Noto Serif SC", Georgia, serif';
const SANS = '-apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

/** "My word galaxy": the live render framed as a 4:5 poster. */
export async function shareGalaxy(source: HTMLCanvasElement, lit: number, total: number, paper: boolean) {
  try {
    const W = 1080;
    const H = 1350;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    await document.fonts.load(`600 72px ${SERIF}`).catch(() => null);
    const bg = paper ? "#f6f1e7" : "#090c18";
    const ink = paper ? "#1a2035" : "#f3ecdf";
    const muted = paper ? "#606373" : "#c8c1b3";
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    // Cover-fit the galaxy into the upper part of the poster.
    const box = { x: 0, y: 0, w: W, h: 1020 };
    const s = Math.max(box.w / source.width, box.h / source.height);
    const sw = box.w / s;
    const sh = box.h / s;
    g.drawImage(source, (source.width - sw) / 2, (source.height - sh) / 2, sw, sh, box.x, box.y, box.w, box.h);
    const fade = g.createLinearGradient(0, 760, 0, 1080);
    fade.addColorStop(0, `${bg}00`);
    fade.addColorStop(1, bg);
    g.fillStyle = fade;
    g.fillRect(0, 760, W, 330);
    const pad = 72;
    g.fillStyle = muted;
    g.font = `500 28px ${SANS}`;
    g.fillText(tr("share_galaxy_title"), pad, 1110);
    g.fillStyle = ink;
    g.font = `600 76px ${SERIF}`;
    g.fillText(tr("share_galaxy_lit").replace("{lit}", lit.toLocaleString()), pad, 1196);
    g.font = `400 28px ${SANS}`;
    g.fillStyle = muted;
    g.fillText(tr("share_galaxy_sub").replace("{total}", total.toLocaleString()), pad, 1248);
    g.fillStyle = `${ink}29`;
    g.fillRect(pad, H - 66, W - pad * 2, 1);
    g.fillStyle = ink;
    g.font = `600 30px ${SERIF}`;
    g.fillText("Stella · IELTS", pad, H - 26);
    g.font = `400 24px ${SANS}`;
    g.fillStyle = muted;
    const tag = tr("share_galaxy_tagline");
    g.fillText(tag, W - pad - g.measureText(tag).width, H - 28);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (!blob) throw new Error("no blob");
    const file = new File([blob], "stella-galaxy.png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] }).catch(() => null);
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(tr("galaxy_saved"), "ok");
  } catch {
    toast(tr("galaxy_failed"), "warn");
  }
}
