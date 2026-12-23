import { useId } from "react";
import { isNoel } from "../lib/noel";

/** Today's postmark. */
export function Postmark() {
  const id = useId();
  const d = new Date();
  const ring = `STELLA ✦ ${isNoel(d) ? "NOEL" : "IELTS"} ✦ `;
  return (
    <svg className="postmark" viewBox="0 0 210 112" aria-hidden="true">
      <circle cx="56" cy="56" r="52" />
      <circle cx="56" cy="56" r="34" />
      <path id={id} d="M56 15.5a40.5 40.5 0 1 1-.01 0" stroke="none" />
      <text className="postmark-ring">
        <textPath href={"#" + id} textLength="250">
          {ring + ring}
        </textPath>
      </text>
      <text x="56" y="60" className="postmark-day">
        {d.getDate()}.{d.getMonth() + 1}
      </text>
      <text x="56" y="75" className="postmark-year">
        {d.getFullYear()}
      </text>
      {[26, 41, 56, 71, 86].map((y) => (
        <path key={y} d={`M112 ${y}q12-9 24 0t24 0 24 0 22-3`} />
      ))}
    </svg>
  );
}
