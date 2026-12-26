import { Volume2 } from "lucide-react";
import { useRef, useState } from "react";
import { useT } from "../i18n";
import { play } from "../lib/audio";
import { toast } from "./Toast";

export function Speak({
  url,
  text,
  accent = "uk",
  label,
  size = "md",
  className = "",
  recordedOnly = false,
}: {
  url: string | null;
  text: string;
  accent?: "uk" | "us";
  label?: React.ReactNode;
  size?: "sm" | "md";
  className?: string;
  recordedOnly?: boolean;
}) {
  const t = useT();
  const [on, setOn] = useState(false);
  const presses = useRef(0);
  const run = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const mine = ++presses.current;
    setOn(true);
    try {
      if (await play(url, text, accent, 1, !recordedOnly) === "unavailable") {
        toast(t("play_recording_failed"), "warn");
      }
    } finally {
      // A second press has started it over: then it is still playing.
      if (mine === presses.current) setOn(false);
    }
  };
  return (
    <button
      type="button"
      className={`speak speak-${size} ${on ? "is-on" : ""} ${label ? "has-label" : ""} ${className}`}
      onClick={run}
      aria-label={t("play_audio_of").replace("{text}", typeof label === "string" ? label : text)}
      title={t("play_audio")}
    >
      <span className="speak-icon">
        <Volume2 size={size === "sm" ? 15 : 18} strokeWidth={1.8} />
        <span className="speak-waves" />
      </span>
      {label && <span className="speak-label">{label}</span>}
    </button>
  );
}
