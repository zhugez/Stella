import { useState } from "react";
import { useT } from "../i18n";

const MAX = 100;

/** New words a day, typed by the learner. What is being typed may be empty or out of range; what is kept never is. */
export function DailyNew({ value, onPick }: { value: number; onPick: (n: number) => void }) {
  const t = useT();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="daily-new">
      {t("daily_custom")}
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX}
        value={draft ?? value}
        onChange={(e) => {
          setDraft(e.target.value);
          if (e.target.value) onPick(Math.min(MAX, Math.max(1, Math.round(Number(e.target.value)))));
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}
