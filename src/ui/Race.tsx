import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ANIMALS, animalsOf, CAMPS, campsOf, GOAL_EACH, type Member } from "../account/team";
import { useT } from "../i18n";

/** The eight camps on the trail, in percent of the picture, lowest first. `left`: the flag points away from the mountain. */
const TRAIL: { x: number; y: number; left?: boolean }[] = [
  { x: 37.1, y: 78.1, left: true },
  { x: 48, y: 72.1 },
  { x: 62.7, y: 66.1 },
  { x: 40.3, y: 58.7, left: true },
  { x: 59.3, y: 51.2 },
  { x: 43.4, y: 43.8, left: true },
  { x: 55.3, y: 36.8 },
  { x: 50.2, y: 24.2 },
];
/** Where those without points wait, on the open page. */
const PAGE = [52, 61.5, 71, 42.5, 80.5, 90, 23, 33].map((x) => ({ x, y: 85.5 }));
const at = ({ x, y }: { x: number; y: number }) => `${x}cqw ${y}cqh`;

/** One of the twenty paper animals. */
export function Animal({ n }: { n: number }) {
  return <i className="animal" aria-hidden="true" style={{ backgroundPosition: `${((n % 4) / 3) * 100}% ${(Math.floor(n / 4) / 4) * 100}%` }} />;
}

/** All twenty to choose from. The ones in `taken` belong to the people named there. */
export function AnimalPicker({ mine, taken, onPick }: { mine: number; taken?: Map<number, string>; onPick: (n: number) => void }) {
  const t = useT();
  const names = t("animals").split(",");
  return (
    <div className="animal-picker" role="group" aria-label={t("team_animal")}>
      {Array.from({ length: ANIMALS }, (_, n) => {
        const owner = taken?.get(n);
        const label = owner ? t("team_animal_of").replace("{animal}", names[n]).replace("{name}", owner) : names[n];
        return (
          <button key={n} type="button" aria-pressed={n === mine} aria-label={label} title={label} disabled={!!owner} onClick={() => onPick(n)}>
            <Animal n={n} />
            <small aria-hidden="true">{owner ?? names[n]}</small>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The week as a climb: a mountain unfolds from the book, and the more words someone remembered, the higher their animal gets.
 * Together they fill the star, which shines at the team's goal. The scene itself is hidden from screen readers; the list below says the same.
 */
export function Race({ members, title, lead, note }: { members: Member[]; title: string; lead?: string; note?: string }) {
  const t = useT();
  const scene = useRef<HTMLDivElement>(null);
  const [up, setUp] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setUp((was) => was || e.isIntersecting), { threshold: 0.35 });
    io.observe(scene.current!);
    return () => io.disconnect();
  }, []);

  const animals = animalsOf(members);
  // Members come best first. The mountain takes the best ones and you.
  const crew = members.filter((m, i) => m.me || i < (members.findIndex((x) => x.me) < CAMPS ? CAMPS : CAMPS - 1));
  const camps = campsOf(crew.map((m) => m.points));
  const total = members.reduce((n, m) => n + m.points, 0);
  const goal = members.length * GOAL_EACH;
  const best = Math.max(1, ...members.map((m) => m.last));

  useEffect(() => {
    if (!up || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Everyone walks the trail, bend by bend, once the mountain stands.
    scene.current!.querySelectorAll<HTMLElement>("[data-camp]").forEach((el, i) => {
      const camp = Number(el.dataset.camp);
      if (camp >= 0) el.animate([{ translate: at({ x: 30, y: 86 }) }, ...TRAIL.slice(0, camp + 1).map((p) => ({ translate: at(p) }))], { duration: 700 + camp * 330, delay: 900 + i * 110, easing: "ease-in-out", fill: "backwards" });
    });
  }, [up]);

  return (
    <div className={`race ${up ? "is-up" : ""} ${total >= goal ? "is-lit" : ""}`} ref={scene}>
      <div className="race-head">
        {note && <p className="race-note">{note}</p>}
        <h3>{title}</h3>
        {lead && <p className="race-lead">{lead}</p>}
      </div>
      <div className="race-art" aria-hidden="true">
        <i className="race-ridge" />
        <i className="race-shade" />
        <i className="race-peak" />
        <ol>
          {crew.map((m, i) => {
            const camp = camps[i];
            const spot = camp < 0 ? PAGE[i - camps.indexOf(-1)] : TRAIL[camp];
            const kind = [camp < 0 ? "is-waiting" : TRAIL[camp].left ? "is-left" : "", m.me ? "is-me" : "", i === 0 && camp >= 0 ? "is-first" : "", !m.me && i > 4 ? "is-extra" : ""].join(" ");
            return (
              <li key={m.id} data-camp={camp} className={kind} style={{ translate: at(spot), zIndex: 10 - camp, "--late": `${1500 + Math.max(0, camp) * 330 + i * 110}ms` } as CSSProperties}>
                <Animal n={animals.get(m.id)!} />
                <span className="race-flag">
                  <b>
                    {m.nick || t("team_you")}
                    {m.last === best && " ★"}
                  </b>
                  {m.nick && <em>{m.points.toLocaleString()}</em>}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      {note && (
        <div className="race-star" aria-hidden="true" style={{ "--fill": up ? Math.min(1, total / goal) : 0 } as CSSProperties}>
          <svg viewBox="0 0 100 100">
            <use href="#race-star" className="race-star-paper" />
            <use href="#race-star" className="race-star-gold" />
            <defs>
              <g id="race-star">
                {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
                  <g key={a} transform={`rotate(${a} 50 50)`}>
                    <path d={a % 90 ? "M50 50V20L43 42Z" : "M50 50V2L41 41Z"} fillOpacity="0.72" />
                    <path d={a % 90 ? "M50 50V20L57 42Z" : "M50 50V2L59 41Z"} />
                  </g>
                ))}
              </g>
            </defs>
          </svg>
          <span>
            {total.toLocaleString()} / {goal.toLocaleString()}
          </span>
        </div>
      )}
    </div>
  );
}
