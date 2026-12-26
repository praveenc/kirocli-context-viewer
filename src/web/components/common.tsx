// Shared building blocks: the type badge (color plus icon plus label, NFR-U1) and numbers with
// their provenance (NFR-R1).
import { useEffect, useRef, useState, type JSX, type ReactNode, type RefObject } from "react";
import type { BlockTypeDef, Provenance } from "../../core/types.js";
import { PROVENANCE_HELP, PROVENANCE_LABEL } from "../lib/format.js";
import { Icon } from "./Icon.js";

/** The width of an element, kept up to date. `initial` is the width before the first measurement. */
export function useWidth(initial: number): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = (cw: number): void => {
      if (cw > 50) setW(Math.floor(cw));
    };
    set(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((es) => set(es[0]?.contentRect.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function Swatch({ color }: { color: string }): JSX.Element {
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

/**
 * How a number was obtained, for screen readers and on hover. Sighted readers get it from the
 * number itself: an estimate is lighter, and one legend explains it (NFR-R1, D-110).
 */
export function Prov({ p }: { p: Provenance }): JSX.Element {
  return (
    <span className={`prov prov-${p}`} title={PROVENANCE_HELP[p]} data-provenance={p}>
      <span className="sr-only">{PROVENANCE_LABEL[p]}</span>
    </span>
  );
}

/** A number in the style of its provenance. */
export function Num({ value, p, unit }: { value: ReactNode; p: Provenance; unit?: string }): JSX.Element {
  return (
    <span className={`num num-${p}`} title={PROVENANCE_HELP[p]}>
      <span className="num-value">{value}</span>
      {unit && <span className="num-unit"> {unit}</span>} <Prov p={p} />
    </span>
  );
}

/** The one provenance legend of a view. */
export function ProvenanceLegend(): JSX.Element {
  return (
    <p className="prov-legend" data-testid="provenance-legend">
      Numbers in this style are exact. <span className="num-estimated">Lighter numbers</span> are estimates that add up to Kiro CLI’s own total.
    </p>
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
