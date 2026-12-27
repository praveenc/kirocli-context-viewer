// "What to fix": likely waste in the window, the largest first (FR-17).
import { useState, type JSX } from "react";
import { mid } from "../lib/chart.js";
import { fmtTokens, plural } from "../lib/format.js";
import { openBlock, useMoment } from "../lib/moment.js";
import { shareOf, Sw, titleOf } from "./common.js";

/** Blocks that one card names. The rest are in the views that it points at. */
const CHIPS = 6;

export function Findings(): JSX.Element {
  const m = useMoment();
  const [open, setOpen] = useState(false);
  const { findings } = m;
  // A block can be in two findings, for example a large result of a call that failed. Count it once.
  const held = new Map<string, number>();
  for (const f of findings) {
    const all = f.blocks.reduce((s, id) => s + (m.block(id)?.tokens ?? 0), 0);
    for (const id of f.blocks) held.set(id, Math.max(held.get(id) ?? 0, all > 0 ? (f.tokens * (m.block(id)?.tokens ?? 0)) / all : 0));
  }
  const tokens = [...held.values()].reduce((s, v) => s + v, 0);
  const max = Math.max(1, ...findings.map((f) => f.tokens));
  return (
    <details className="card" data-testid="findings" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span className="chev" aria-hidden="true" />
        <h2>What to fix</h2>
        <span className="sum">
          {findings.length === 0 && <span className="hint">Nothing to fix at this point</span>}
          {findings.length > 0 && (
            <>
              <span className="n">{plural(findings.length, "finding")}</span>
              {(["high", "medium", "low"] as const).map((k) => {
                const n = findings.filter((f) => f.severity === k).length;
                return n > 0 && <span key={k} className="sev" data-severity={k}>{n} {k}</span>;
              })}
              <span className="hint" data-tip="Tokens that these findings are about">{fmtTokens(tokens)} tokens · {shareOf(tokens, m.step.used)} of used</span>
              <span className="top-one">{findings[0]!.title}</span>
            </>
          )}
        </span>
      </summary>
      {open && (
        <div className="fgrid">
          {findings.map((f) => (
            <article key={f.id} className="fd" data-testid="finding" data-finding={f.id}>
              <div className="fh"><span className="sev" data-severity={f.severity}>{f.severity}</span><span className="tk">{fmtTokens(f.tokens)}</span></div>
              <h3>{f.title}</h3>
              <div className="fbar" data-tip={`${shareOf(f.tokens, m.step.used)} of used`}><i style={{ width: `${(f.tokens / max) * 100}%` }} /></div>
              <p>{f.why}</p>
              <p><b>Fix</b> {f.fix}</p>
              <div>
                {f.blocks.slice(0, CHIPS).map((id) => {
                  const b = m.block(id);
                  return b && (
                    <button key={id} type="button" className="blk" data-block={id} data-tip="Open in the inspector" onClick={() => openBlock(m, b)}>
                      <Sw part={m.partOf(b)} />{mid(titleOf(b, m.labelOf(b)), 30)} <span className="est">{fmtTokens(b.tokens)}</span>
                    </button>
                  );
                })}
                {f.blocks.length > CHIPS && <span className="hint"> and {f.blocks.length - CHIPS} more</span>}
              </div>
            </article>
          ))}
        </div>
      )}
    </details>
  );
}
