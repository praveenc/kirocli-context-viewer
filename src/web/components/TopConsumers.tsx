// The largest consumers (FR-7): top 5, expandable to 20, by block, type, tool, MCP server, skill
// and steering file. In-window main blocks only.
import { useMemo, useState, type JSX } from "react";
import { go } from "../lib/api.js";
import { fmtPct, fmtTokens } from "../lib/format.js";
import { RANK_KINDS, rank, type RankKind, type RankRow } from "../lib/rank.js";
import { getState, setState, typeOf, useNumberStyle, useStore } from "../lib/store.js";
import { Num, Panel, Prov, TypeBadge } from "./common.js";
import "./list.css";

export function TopConsumers(): JSX.Element | null {
  useNumberStyle();
  const data = useStore((s) => s.data);
  const types = useStore((s) => s.types);
  const [kind, setKind] = useState<RankKind>("block");
  const [expanded, setExpanded] = useState(false);
  const blocks = data?.blocks;
  const limit = expanded ? 20 : 5;
  const ranked = useMemo(() => (blocks ? rank(blocks, kind, 21) : []), [blocks, kind]);
  const rows = useMemo(() => ranked.slice(0, limit), [ranked, limit]);
  const available = ranked.length;
  if (!data) return null;
  const sessionId = data.id;

  function pick(r: RankRow): void {
    if (kind === "block") go(sessionId, r.key);
    else if (kind === "type") {
      const f = getState().filters;
      setState({ filters: { ...f, types: [r.key] } });
    }
  }

  const clickable = kind === "block" || kind === "type";
  return (
    <Panel title="Largest consumers" id="top">
      <div className="tabs" role="group" aria-label="Group by">
        {RANK_KINDS.map((k) => (
          <button key={k.kind} type="button" className="btn small" aria-pressed={kind === k.kind} onClick={() => setKind(k.kind)}>
            {k.label}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="muted">Nothing in the window for this grouping.</p>
      ) : (
        <ol className="top-list" data-testid="top-list">
          {rows.map((r, i) => {
            const inner = (
              <>
                <span className="rank">{i + 1}</span>
                <span className="name">
                  {r.type && <TypeBadge def={typeOf(types, r.type)} compact />}
                  <span title={r.key}>{kind === "type" ? typeOf(types, r.key).label : r.name}</span>
                </span>
                <span className="r">
                  <Num value={fmtTokens(r.tokens)} p={r.provenance} />
                </span>
                <span className="r">{fmtPct(r.pct)} <Prov p={r.provenance} compact /></span>
              </>
            );
            return (
              <li key={r.key} data-testid="top-row" data-key={r.key}>
                {clickable ? (
                  <button type="button" className="top-item" onClick={() => pick(r)}>
                    {inner}
                  </button>
                ) : (
                  <div className="top-item">{inner}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {(expanded || available > 5) && (
        <div className="top-foot">
          <button type="button" className="btn small" onClick={() => setExpanded(!expanded)}>
            {expanded ? "Show top 5" : "Show top 20"}
          </button>
        </div>
      )}
    </Panel>
  );
}
