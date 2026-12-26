import { useEffect, useRef, useState } from "react";
import { depthOf } from "../atlas/depth";

const HUES = ["#C4573A", "#7F9B77", "#D9A03A", "#5F7FA3", "#A86B8C", "#4E7C76"];

interface Props {
  src: string | null;
  word: string;
  topic?: number;
  className?: string;
  eager?: boolean;
  srcSet?: string;
  sizes?: string;
  alt?: string;
}

/** Square illustration with a typographic plate as an intentional fallback. Each picture gets its own element, so nothing of the last one is left over. */
export function Illustration(props: Props) {
  return <Picture key={props.src} {...props} />;
}

function Picture({
  src,
  word,
  topic = 0,
  className = "",
  eager = false,
  srcSet,
  sizes,
  alt,
}: Props) {
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const showImg = src && state !== "error";
  const fig = useRef<HTMLElement>(null);
  const deep = depthOf(src);
  useEffect(() => {
    const img = fig.current?.querySelector("img");
    if (state !== "ok" || !img || !deep) return;
    let flat: (() => void) | null = () => {};
    // On its own, with the drawing engine behind it: a picture is complete without.
    void import("./relief").then(({ relief }) => flat && (flat = relief(fig.current!, img, deep)), () => null);
    return () => {
      flat?.();
      flat = null;
    };
  }, [state, deep]);
  return (
    <figure ref={fig} className={`illo ${showImg && state === "ok" ? "is-loaded" : ""} ${className}`}>
      {showImg ? (
        <img
          src={src}
          srcSet={srcSet}
          sizes={sizes}
          alt={alt ?? ""}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
          decoding="async"
          draggable={false}
          onLoad={() => setState("ok")}
          onError={() => setState("error")}
        />
      ) : (
        <div className="plate" style={{ "--hue": HUES[topic % HUES.length], "--len": Math.max(4, word.length) } as React.CSSProperties} aria-hidden="true">
          <span className="plate-initial">{word.slice(0, 1)}</span>
          <span className="plate-word">{word}</span>
          <i className="plate-rule" />
        </div>
      )}
    </figure>
  );
}
