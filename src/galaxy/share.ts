import { tr } from "../i18n";
import { poster, SANS, SERIF, sharePng, sign, write } from "../ui/share";
import { toast } from "../ui/Toast";

/** "My word galaxy": the live render framed as a 4:5 poster. */
export async function shareGalaxy(source: HTMLCanvasElement, lit: number, total: number, paper: boolean) {
  try {
    await document.fonts.load(`600 72px ${SERIF}`).catch(() => null);
    const bg = paper ? "#f6f1e7" : "#090c18";
    const ink = paper ? "#1a2035" : "#f3ecdf";
    const muted = paper ? "#606373" : "#c8c1b3";
    const { canvas, ctx: g } = poster(1080, 1350, bg);
    const { width: W, height: H } = canvas;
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
    write(g, tr("share_galaxy_title"), pad, 1110, `500 28px ${SANS}`, muted);
    write(g, tr("share_galaxy_lit").replace("{lit}", lit.toLocaleString()), pad, 1196, `600 76px ${SERIF}`, ink);
    write(g, tr("share_galaxy_sub").replace("{total}", total.toLocaleString()), pad, 1248, `400 28px ${SANS}`, muted);
    g.fillStyle = `${ink}29`;
    g.fillRect(pad, H - 66, W - pad * 2, 1);
    sign(g, { pad, y: H - 26, name: 30, motto: 24, text: tr("share_galaxy_tagline"), ink, muted });
    await sharePng(canvas, "stella-galaxy.png", "galaxy_saved");
  } catch {
    toast(tr("galaxy_failed"), "warn");
  }
}
