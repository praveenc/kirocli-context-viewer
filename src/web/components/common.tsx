// Shared building blocks: the type badge (color plus icon plus label, NFR-U1) and numbers with
// their provenance (NFR-R1).
import type { JSX, ReactNode } from "react";
import type { BlockTypeDef, Provenance } from "../../core/types.js";
import { PROVENANCE_HELP, PROVENANCE_LABEL } from "../lib/format.js";
import { Icon } from "./Icon.js";

export function Swatch({ color }: { color: string }): JSX.Element {
  return <span className="swatch" data-color={color} ref={(el) => el?.style.setProperty("--c", color)} aria-hidden="true" />;
}

/** A block type shown with two channels: its color and its icon with a text label. */
export function TypeBadge({ def, compact = false }: { def: BlockTypeDef; compact?: boolean }): JSX.Element {
  return (
    <span className="type-badge" data-type={def.id} title={def.description ?? def.label}>
      <Swatch color={def.color} />
      <span className="type-icon" ref={(el) => el?.style.setProperty("--c", def.color)}>
        <Icon name={def.icon} size={14} />
      </span>
      {!compact && <span className="type-label">{def.label}</span>}
      {compact && <span className="sr-only">{def.label}</span>}
    </span>
  );
}

const SHORT: Record<Provenance, string> = { reported: "rep", derived: "der", estimated: "est" };

/** The provenance tag. `compact` shows a 3-letter form for narrow cells; the full word stays in the title and for screen readers. */
export function Prov({ p, compact = false }: { p: Provenance; compact?: boolean }): JSX.Element {
  return (
    <span className={`prov prov-${p}`} title={PROVENANCE_HELP[p]} data-provenance={p}>
      {compact ? (
        <>
          <span aria-hidden="true">{SHORT[p]}</span>
          <span className="sr-only">{PROVENANCE_LABEL[p]}</span>
        </>
      ) : (
        PROVENANCE_LABEL[p]
      )}
    </span>
  );
}

/** The weakest provenance of a set: one estimated member makes the whole sum estimated. */
export function weakest(ps: Iterable<Provenance>): Provenance {
  let out: Provenance = "reported";
  for (const p of ps) {
    if (p === "estimated") return "estimated";
    if (p === "derived") out = "derived";
  }
  return out;
}

/** A number followed by its provenance tag. */
export function Num({ value, p, unit }: { value: ReactNode; p: Provenance; unit?: string }): JSX.Element {
  return (
    <span className="num">
      <span className="num-value">{value}</span>
      {unit && <span className="num-unit"> {unit}</span>} <Prov p={p} />
    </span>
  );
}

export function Panel({ title, children, actions, id }: { title: string; children: ReactNode; actions?: ReactNode; id?: string }): JSX.Element {
  const hid = id ? `${id}-title` : undefined;
  return (
    <section className="panel" aria-labelledby={hid} id={id}>
      <header className="panel-head">
        <h2 id={hid}>{title}</h2>
        {actions && <div className="panel-actions">{actions}</div>}
      </header>
      <div className="panel-body">{children}</div>
    </section>
  );
}
