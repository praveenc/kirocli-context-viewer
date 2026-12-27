// The blocks of a turn, request by request, with each tool result under its call. The waterfall and
// the turn view of the inspector share it.
import { useState, type JSX } from "react";
import { isCallBlock } from "../../core/ledger/consumers.js";
import type { Block } from "../../core/types.js";
import { fmtTokens } from "../lib/format.js";
import { openBlock, openRequest, useMoment } from "../lib/moment.js";
import { partColor } from "../lib/parts.js";
import { EVENT_LABEL, Gly, Size, Sw, titleOf } from "./common.js";

/** Groups on show before "Show more", and blocks in one group. */
const GROUPS = 30;
const BLOCKS = 100;

/** Calls and what they gave, side by side: [block, is it a result under its call]. */
function ordered(blocks: Block[]): [Block, boolean][] {
  const calls = new Set(blocks.filter(isCallBlock).map((b) => b.id));
  const results = new Map<string, Block[]>();
  for (const b of blocks) if (b.call && !isCallBlock(b) && calls.has(b.call.id)) results.set(b.call.id, [...(results.get(b.call.id) ?? []), b]);
  return blocks.flatMap((b): [Block, boolean][] => {
    if (b.call && !isCallBlock(b) && calls.has(b.call.id)) return [];
    return [[b, false], ...(isCallBlock(b) ? (results.get(b.id) ?? []) : []).map((x): [Block, boolean] => [x, true])];
  });
}

function Item({ b, indent, max }: { b: Block; indent: boolean; max: number }): JSX.Element {
  const m = useMoment();
  const part = m.partOf(b);
  const st = b.status;
  return (
    <button type="button" className={indent ? "it ind" : "it"} data-block={b.id} data-testid="request-item" onClick={() => openBlock(m, b)}>
      <Sw part={part} />
      <span className="n">
        {st === "failed" || st === "denied" ? <Gly k={st} title={st} /> : b.call && st === "ok" ? <span className="okc" role="img" aria-label="ok">✓</span> : null}
        {titleOf(b, m.labelOf(b))} <span className="ty">{m.labelOf(b)}</span>
        {!b.inWindow && <span className="tag">evicted</span>}
      </span>
      <span className="mt" aria-hidden="true"><i style={{ width: `${(b.tokens / max) * 100}%`, background: partColor(part) }} /></span>
      <span className="v"><Size b={b} /></span>
    </button>
  );
}

export function Requests({ turn }: { turn: number }): JSX.Element {
  const m = useMoment();
  const [all, setAll] = useState(false);
  const groups = new Map<number, Block[]>();
  let max = 1;
  for (const s of m.seen) {
    if (m.turnOf(s) !== turn) continue;
    const b = m.block(s.id) ?? s;
    const list = groups.get(b.request ?? 0);
    if (list) list.push(b);
    else groups.set(b.request ?? 0, [b]);
    max = Math.max(max, b.tokens);
  }
  const list = [...groups].sort((a, b) => a[0] - b[0]);
  const hidden = all ? 0 : Math.max(0, list.length - GROUPS);
  if (!list.length) return <p className="hint">No blocks in this turn.</p>;
  return (
    <div className="wx" data-testid="requests" data-turn={turn}>
      {hidden > 0 && <button type="button" className="btn sm" onClick={() => setAll(true)}>{`Show ${hidden} earlier requests`}</button>}
      {list.slice(hidden).map(([r, blocks]) => {
        const notes = [...new Set((m.events.get(r) ?? []).filter((e) => e.kind !== "failed" && e.kind !== "denied" && m.turnOf(e.block) === turn).map((e) => e.kind))];
        return (
          <div className="rq" key={r}>
            <div className="rqh">
              <button type="button" className="lnk" onClick={() => openRequest(m, r)}>{r ? `Request ${r}` : "Startup"}</button>
              <span>+{fmtTokens(m.steps[r]?.added ?? 0)}</span>
              {notes.map((k) => <span key={k} className="ev-key"><Gly k={k} />{EVENT_LABEL[k]}</span>)}
            </div>
            {ordered(blocks).slice(0, BLOCKS).map(([b, indent]) => <Item key={b.id} b={b} indent={indent} max={max} />)}
            {blocks.length > BLOCKS && <p className="hint">{`The first ${BLOCKS} of ${blocks.length}. The blocks table has them all.`}</p>}
          </div>
        );
      })}
    </div>
  );
}
