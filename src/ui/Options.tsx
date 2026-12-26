import { Check, X } from "lucide-react";

/** The answers to choose from. Once one is `picked`, the right one is marked and the rest step back. */
export function Options({ items, answer, picked, lang, className, onPick }: { items: { id: string; label: string }[]; answer: string; picked?: string | null; lang: string; className: string; onPick: (id: string) => void }) {
  const over = picked !== undefined && picked !== null;
  return (
    <ul className={`options ${className}`}>
      {items.map(({ id, label }, i) => {
        const isAnswer = id === answer;
        const chosen = picked === id;
        return (
          <li key={id}>
            <button className={`option ${over ? (isAnswer ? "is-answer" : chosen ? "is-chosen" : "is-dim") : ""}`} data-option={id} onClick={() => onPick(id)} disabled={over}>
              <kbd>{i + 1}</kbd>
              <span lang={lang}>{label}</span>
              {over && isAnswer && <Check size={20} className="option-mark" />}
              {chosen && !isAnswer && <X size={20} className="option-mark" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
