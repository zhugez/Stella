import { Box, Image as ImageIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "../i18n";

/** A word's 3D model in the picture frame. `children` is its picture: shown while loading, on request, and where WebGL is missing. */
export function WordModel({ id, word, children }: { id: string; word: string; children: ReactNode }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const [flat, setFlat] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const label = t("model_aria").replace("{word}", word);
  useEffect(() => {
    if (flat) return;
    let gone = false;
    let free = () => {};
    setState("loading");
    const fail = () => !gone && setState("failed");
    import("./model3d")
      .then((m) => (gone ? null : m.showModel(host.current!, `${import.meta.env.BASE_URL}atlas/models/${id}.glb`, matchMedia("(prefers-reduced-motion: reduce)").matches, fail)))
      .then((view) => {
        if (!view) return;
        free = view.free;
        if (gone) return free();
        view.cv.tabIndex = 0;
        view.cv.setAttribute("role", "img");
        view.cv.setAttribute("aria-label", label);
        setState("ready");
      })
      .catch(fail);
    return () => {
      gone = true;
      free();
    };
  }, [id, flat, label]);
  const shown = !flat && state === "ready";
  return (
    <div className={`word-model ${shown ? "is-ready" : ""}`}>
      {!shown && children}
      {!flat && state !== "failed" && <div className="word-model-stage" ref={host} />}
      {state !== "failed" && (
        <button type="button" className="word-model-switch" onClick={() => setFlat(!flat)}>
          {flat ? <Box size={15} aria-hidden="true" /> : <ImageIcon size={15} aria-hidden="true" />} {t(flat ? "model_show" : "model_picture")}
        </button>
      )}
      {shown && <p className="word-model-hint">{t("model_hint")}</p>}
    </div>
  );
}
