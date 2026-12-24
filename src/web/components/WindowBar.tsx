// The window bar (FR-3) and its legend (FR-4): used and free space, split by block type.
import type { JSX } from "react";
import { weakestProvenance } from "../../core/provenance.js";
import type { Block } from "../../core/types.js";
import { fmtCredits, fmtPct, fmtTokens } from "../lib/format.js";
import { chooseNumberStyle, getState, setState, typeOf, useNumberStyle, useStore } from "../lib/store.js";
import { Num, Panel, Prov, TypeBadge } from "./common.js";
import type { Provenance } from "../../core/types.js";

interface Seg {
  type: string;
  tokens: number;
  chars: number;
  blocks: number;
  overCounted: boolean;
  prov: Provenance;
}

function segments(blocks: Block[], overCounted: Set<string>): Seg[] {
  const by = new Map<string, Seg>();
  for (const b of blocks) {
    if (!b.inWindow || b.scope !== "main") continue;
    const s = by.get(b.type) ?? { type: b.type, tokens: 0, chars: 0, blocks: 0, overCounted: false, prov: "reported" as Provenance };
    s.prov = weakestProvenance([s.prov, b.provenance.tokens]);
    s.tokens += b.tokens;
    s.chars += b.chars;
    s.blocks += 1;
    if (overCounted.has(b.category)) s.overCounted = true;
    by.set(b.type, s);
  }
  return [...by.values()].sort((a, b) => b.tokens - a.tokens);
}

function toggleType(type: string): void {
  const f = getState().filters;
  const on = f.types.length === 1 && f.types[0] === type;
  setState({ filters: { ...f, types: on ? [] : [type] } });
}

function NumberStyleToggle(): JSX.Element {
  const style = useStore((s) => s.numberStyle);
  return (
    <div className="seg" role="group" aria-label="Number format" data-testid="number-style">
      <button type="button" className="btn small" aria-pressed={style === "full"} onClick={() => chooseNumberStyle("full")} title="Show every digit, in every panel">
        1,234
      </button>
      <button type="button" className="btn small" aria-pressed={style === "compact"} onClick={() => chooseNumberStyle("compact")} title="Show thousands as k and millions as M, in every panel">
        1.2k
      </button>
    </div>
  );
}

export function WindowBar(): JSX.Element | null {
  useNumberStyle();
  const data = useStore((s) => s.data);
  const types = useStore((s) => s.types);
  const filterTypes = useStore((s) => s.filters.types);
  if (!data) return null;
  const w = data.window;
  const over = new Set(w.categories.filter((c) => c.overCounted).map((c) => c.id));
  const segs = segments(data.blocks, over);
  const size = w.sizeTokens || 1;
  const free = Math.max(0, size - w.usedTokens);
  // kiro-cli's own percentage when known; after a compaction, the viewer's estimate until the next one.
  const usageProv: Provenance = w.usageKnown ? "reported" : "estimated";
  return (
    <Panel
      title="Context window"
      id="window"
      actions={
        <>
          <span className="muted">
            {fmtTokens(w.usedTokens)} of {fmtTokens(w.sizeTokens)} tokens <Prov p={w.sizeProvenance} />
          </span>
          <NumberStyleToggle />
        </>
      }
    >
      <div className="headline">
        <span className="big" data-testid="usage-pct">
          {fmtPct(w.usagePercentage)}
        </span>
        <span data-testid="usage-prov">
          <Prov p={usageProv} />
        </span>
        <span className="kv">
          <span className="k">Used</span>
          <span className="v">
            <Num value={fmtTokens(w.usedTokens)} p={w.usedProvenance} unit="tokens" />
          </span>
        </span>
        <span className="kv">
          <span className="k">Free</span>
          <span className="v">
            <Num value={fmtTokens(free)} p={w.usedProvenance} unit="tokens" />
          </span>
        </span>
        <span className="kv" data-testid="window-credits">
          <span className="k">Credits so far</span>
          <span className="v">
            {fmtCredits(data.credits?.total)} {data.credits && <Prov p="reported" />}
          </span>
        </span>
        <span className="kv">
          <span className="k">Usage figure</span>
          <span className="v">{w.usageKnown ? `kiro-cli, ${Math.round(w.anchorAgeMs / 1000)} s before the last event` : "unknown until kiro-cli writes the next value"}</span>
        </span>
        {w.epoch > 0 && (
          <span className="kv">
            <span className="k">Compactions</span>
            <span className="v">{w.epoch}</span>
          </span>
        )}
      </div>
      <div className="wbar" role="img" aria-label={`Context window ${fmtPct(w.usagePercentage)} used, ${usageProv}`} data-testid="window-bar">
        {segs.map((s) => {
          const def = typeOf(types, s.type);
          const pct = (s.tokens / size) * 100;
          if (pct <= 0) return null;
          return (
            <span
              key={s.type}
              className="wbar-seg"
              data-type={s.type}
              title={`${def.label}: ${fmtTokens(s.tokens)} tokens, ${fmtPct(pct)}`}
              ref={(el) => {
                if (!el) return;
                el.style.setProperty("--c", def.color);
                el.style.width = `${pct}%`;
              }}
            />
          );
        })}
        <span className="wbar-free" title={`Free: ${fmtTokens(free)} tokens`} />
      </div>
      <div className="wbar-scale" aria-hidden="true">
        <span>0</span>
        <span>{fmtTokens(size / 2)}</span>
        <span>{fmtTokens(size)} tokens</span>
      </div>
      <div className="legend" data-testid="legend">
        {segs.map((s) => {
          const def = typeOf(types, s.type);
          const active = filterTypes.length === 1 && filterTypes[0] === s.type;
          return (
            <button key={s.type} type="button" className="legend-item" aria-pressed={active} onClick={() => toggleType(s.type)} title={`Show only ${def.label}`}>
              <span className="grow">
                <TypeBadge def={def} />
              </span>
              <span className="n">
                {fmtTokens(s.tokens)} · {fmtPct((s.tokens / size) * 100)} <Prov p={s.prov} compact />
              </span>
              {s.overCounted && <span className="over" title="The viewer counted more characters than kiro-cli reported for this category; the blocks are scaled down to kiro-cli's figure.">over-counted</span>}
            </button>
          );
        })}
      </div>
    </Panel>
  );
}
