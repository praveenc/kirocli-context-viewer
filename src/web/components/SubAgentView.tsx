// One sub-agent run as its own ledger (FR-14, R-9). kiro-cli writes no context figure and no
// credits for a child run, so the view has characters and estimated tokens only: no gauge, no
// percentage of window.
import { useEffect, useRef, type JSX } from "react";
import { weakestProvenance } from "../../core/provenance.js";
import { closeSub, go } from "../lib/api.js";
import { fmtCredits, fmtInt, fmtTokens, STATUS_LABEL } from "../lib/format.js";
import { typeOf, useNumberStyle, useStore } from "../lib/store.js";
import { Num, Prov, TypeBadge } from "./common.js";
import { Icon } from "./Icon.js";
import "./feed.css";

function Body({ subId }: { subId: string }): JSX.Element {
  useNumberStyle();
  const data = useStore((s) => s.data);
  const types = useStore((s) => s.types);
  const sub = useStore((s) => s.sub);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") closeSub();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const summary = (sub?.id === subId ? sub.summary : null) ?? data?.subLedgers.find((s) => s.subExecutionId === subId) ?? null;
  const blocks = sub?.id === subId ? sub.blocks : [];
  const agent = summary?.agent ?? "sub-agent";
  const sessionId = data?.id;
  return (
    <aside className="drawer fd-sub" role="dialog" aria-modal="false" aria-labelledby="subagent-title" data-testid="subagent-view" data-sub={subId}>
      <header className="drawer-head">
        <h2 id="subagent-title">
          <span data-testid="subagent-agent">{agent}</span> <span className="muted fd-mono">run {subId}</span>
        </h2>
        <button type="button" className="btn small" ref={closeRef} onClick={closeSub} aria-label="Close sub-agent view" data-testid="subagent-close">
          <Icon name="x" size={14} /> Close
        </button>
      </header>
      <div className="drawer-body">
        <dl className="meta-grid" data-testid="subagent-summary">
          <dt>Model</dt>
          <dd data-testid="subagent-model">{summary?.model || "unknown"}</dd>
          <dt>Status</dt>
          <dd>{summary?.status ? <span className={`badge ${summary.status}`}>{STATUS_LABEL[summary.status] ?? summary.status}</span> : "—"}</dd>
          <dt>Blocks</dt>
          <dd data-testid="subagent-blocks">{summary ? summary.blocks : blocks.length}</dd>
          <dt>Characters</dt>
          <dd data-testid="subagent-chars">{summary ? <Num value={fmtInt(summary.chars)} p={blocks.length ? weakestProvenance(blocks.map((b) => b.provenance.chars)) : "derived"} /> : "—"}</dd>
          <dt>Tokens</dt>
          <dd data-testid="subagent-tokens">{summary ? <Num value={fmtTokens(summary.tokens)} p={blocks.length ? weakestProvenance(blocks.map((b) => b.provenance.tokens)) : "estimated"} /> : "—"}</dd>
        </dl>
        <p className="note" data-testid="subagent-note">
          kiro-cli records no context figure and no credits for a sub-agent run, so there is no window gauge. The viewer counts the characters from the run's files and estimates the tokens. Credits spent by all sub-agent runs of this session are one total: {data?.credits ? <>{fmtCredits(data.credits.delegated)} <Prov p="reported" /></> : "unknown"} delegated.
        </p>
        {blocks.length === 0 ? (
          <p className="muted">{sub?.id === subId && summary ? "This run has no blocks." : "Loading the run…"}</p>
        ) : (
          <table className="fd-table" data-testid="subagent-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Title</th>
                <th>Status</th>
                <th className="r">Characters</th>
                <th className="r">Est. tokens</th>
              </tr>
            </thead>
            <tbody>
              {blocks.map((b) => (
                <tr key={b.id} data-testid="subagent-row" data-block={b.id} data-chars={b.chars} onClick={() => sessionId && go(sessionId, b.id)}>
                  <td>
                    <TypeBadge def={typeOf(types, b.type)} />
                  </td>
                  <td className="wrap">
                    <button type="button" className="linklike" onClick={(e) => { e.stopPropagation(); if (sessionId) go(sessionId, b.id); }}>
                      {b.title}
                    </button>
                  </td>
                  <td>{b.status ? <span className={`badge ${b.status}`}>{STATUS_LABEL[b.status] ?? b.status}</span> : "—"}</td>
                  <td className="r">
                    <Num value={fmtInt(b.chars)} p={b.provenance.chars} />
                  </td>
                  <td className="r">
                    <Num value={fmtTokens(b.tokens)} p={b.provenance.tokens} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </aside>
  );
}

export function SubAgentView(): JSX.Element | null {
  // While a block of the run is open in the inspector, the run steps aside. Closing the block shows it again.
  const subId = useStore((s) => (s.selectedId && s.sub?.blocks.some((b) => b.id === s.selectedId) ? undefined : s.subId));
  return subId ? <Body key={subId} subId={subId} /> : null;
}
