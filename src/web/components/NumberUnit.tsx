// The switch for the unit of token and character counts. It applies to every panel (D-113).
import type { JSX } from "react";
import type { NumberStyle } from "../lib/format.js";
import { chooseNumberStyle, useNumberStyle } from "../lib/store.js";

const UNITS: { id: NumberStyle; label: string; title: string }[] = [
  { id: "k", label: "k", title: "Show counts in thousands: 12.3k" },
  { id: "M", label: "M", title: "Show counts in millions: 0.012M" },
  { id: "raw", label: "Raw", title: "Show every digit: 12,345" },
];

export function NumberUnit(): JSX.Element {
  const style = useNumberStyle();
  return (
    <span className="number-unit">
      <span className="muted" aria-hidden="true">Tokens in</span>
      <span className="seg" role="group" aria-label="Unit of token counts" data-testid="number-unit">
        {UNITS.map((u) => (
          <button key={u.id} type="button" className="btn small" aria-pressed={style === u.id} onClick={() => chooseNumberStyle(u.id)} title={u.title}>{u.label}</button>
        ))}
      </span>
    </span>
  );
}
