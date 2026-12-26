import type { Atlas } from "../atlas/types";
import { sessionStats } from "../store/session";
import { LOCALE, tr, uiLang } from "../i18n";
import { Rating } from "../store/srs";
import type { ActiveSession } from "../store/store";
import { loadImage, poster, SANS, SERIF, sharePng, sign, write } from "./share";
import { toast } from "./Toast";

/** A 4:5 "today I learned" card: a mosaic of the session's illustrations plus first-try accuracy. */
export async function shareSession(atlas: Atlas, s: ActiveSession) {
  try {
    await document.fonts.load(`600 96px ${SERIF}`).catch(() => null);
    const { canvas, ctx } = poster(1080, 1350, "#F3ECDF");
    const { width: W, height: H } = canvas;
    const ids = [...new Set(s.steps.map((x) => x.id))].slice(0, 9);
    const refs = ids.map((id) => atlas.byId.get(id)!).filter(Boolean);
    const pad = 64;
    const gapPx = 16;
    const cell = (W - pad * 2 - gapPx * 2) / 3;
    const imgs = await Promise.all(refs.map((r) => loadImage(atlas.img(r, "thumb") ?? "data:,").catch(() => null)));
    refs.forEach((r, i) => {
      const x = pad + (i % 3) * (cell + gapPx);
      const y = pad + Math.floor(i / 3) * (cell + gapPx);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, cell, cell, 24);
      ctx.clip();
      ctx.fillStyle = "#EAE1D0";
      ctx.fillRect(x, y, cell, cell);
      const img = imgs[i];
      if (img) ctx.drawImage(img, x, y, cell, cell);
      ctx.restore();
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.35)";
      ctx.shadowBlur = 12;
      write(ctx, r.word, x + 20, y + cell - 22, `600 30px ${SERIF}`, "#FBF8F2", cell - 40);
      ctx.restore();
    });
    const st = sessionStats(s);
    const top = pad + 3 * cell + 2 * gapPx + 96;
    const d = new Date();
    const date = uiLang() === "zh" ? `${d.getMonth() + 1}月${d.getDate()}日` : d.toLocaleDateString(LOCALE[uiLang()], { day: "numeric", month: "long" });
    write(ctx, tr("share_session_head").replace("{date}", date).replace("{n}", String(ids.length)), pad, top - 24, `500 28px ${SANS}`, "#8A8C96");
    write(ctx, tr("share_session_title").replace("{n}", String(ids.length)).replace("{acc}", String(st.accuracy)), pad, top + 52, `600 64px ${SERIF}`, "#1E2640", W - pad * 2);
    const wrong = Object.values(s.graded).filter((g) => g === Rating.Again).length;
    write(
      ctx,
      tr("share_session_counts").replace("{new}", String(s.newIds.length)).replace("{review}", String(s.reviewIds.length)).replace("{wrong}", String(wrong)),
      pad,
      top + 112,
      `400 30px ${SANS}`,
      "#5A6075",
    );
    ctx.fillStyle = "rgba(30,38,64,.14)";
    ctx.fillRect(pad, H - 116, W - pad * 2, 2);
    sign(ctx, { pad, y: H - 58, name: 34, motto: 26, text: tr("share_tagline"), ink: "#1E2640", muted: "#8A8C96" });
    await sharePng(canvas, `stella-${d.toISOString().slice(0, 10)}.png`, "result_card_saved");
  } catch {
    toast(tr("result_card_failed"), "warn");
  }
}
