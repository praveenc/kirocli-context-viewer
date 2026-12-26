// The ranked list (FR-7): what uses the context, largest first, with a plain fix hint per row.
// Repeated failures and repeated calls are one row each. A row opens in the inspector.
import { useMemo, useState, type JSX } from "react";
import { consumerKey, consumersOf } from "../../core/ledger/consumers.js";
import type { BlockTypeDef, Consumer, ConsumerMode } from "../../core/types.js";
import { goRow } from "../lib/api.js";
import { fmtShare, fmtTokens, GROUP_LABEL } from "../lib/format.js";
import { getState, inSelection, setState, typeOf, useNumberStyle, useStore, type Selection, type SessionData } from "../lib/store.js";
import { Num, ProvenanceLegend } from "./common.js";
import "./dashboard.css";

const MODES: { mode: ConsumerMode; label: string }[] = [
  { mode: "type", label: "Block type" },
  { mode: "item", label: "Item" },
  { mode: "tool", label: "Tool" },
  { mode: "server", label: "MCP server" },
];

const TOP = 8;
/** Rows added by each click on "Show more", so a session with thousands of items stays fast. */
const PAGE = 200;

/** The name of a row. Block types take their label from the manifest. */
export function consumerName(c: Consumer, types: Map<string, BlockTypeDef>): string {
  if (c.kind === "type" || (c.kind === "blocks" && c.id === `blocks:${c.name}`)) return typeOf(types, c.name).label;
  return c.name;
}

const MONO = new Set(["calls", "failures", "tool", "server"]);

function selectionLabel(sel: Selection): string {
  if (sel.k === "group") return GROUP_LABEL[sel.id] ?? sel.id;
  if (sel.k === "turn") return `Turn ${sel.turn}`;
  return sel.tool ? `Failed calls of ${sel.tool}` : "All failed or blocked calls";
}

function Row({ c, rank, max, current, name, onOpen }: { c: Consumer; rank: number; max: number; current: boolean; name: string; onOpen: () => void }): JSX.Element {
  const ok = ((c.tokens - c.failedTokens) / max) * 100;
  const bad = (c.failedTokens / max) * 100;
  return (
    <li className={current ? "consumer current" : "consumer"} data-testid="consumer" data-key={c.id}>
      <button type="button" onClick={onOpen} aria-current={current || undefined}>
        <span className="consumer-rank">{rank}</span>
        <span className="consumer-name">
          <span className={MONO.has(c.kind) && c.id !== "builtin" ? "mono" : undefined}>{name}</span>
          {c.calls > 1 && <span className="consumer-count"> ×{c.calls}</span>}
          {c.calls === 0 && c.blocks > 1 && <span className="consumer-count"> {c.blocks} blocks</span>}
        </span>
        <span className="consumer-bar" aria-hidden="true">
          <span data-group={c.group} style={{ width: `${ok}%` }} />
          {bad > 0 && <span className="wasted" style={{ width: `${bad}%` }} />}
        </span>
        <span className="consumer-tokens">
          {c.kind === "hook" && c.tokens === 0 ? <span className="muted">not recorded</span> : <><Num value={fmtTokens(c.tokens)} p={c.provenance} /><small>{fmtShare(c.pctOfWindow)}</small></>}
        </span>
        {c.hint && <span className={c.hint.level === "warn" ? "consumer-hint warn" : "consumer-hint"}>{c.hint.text}</span>}
      </button>
    </li>
  );
}

function Body({ data }: { data: SessionData }): JSX.Element {
  useNumberStyle();
  const mode = useStore((s) => s.mode);
  const sel = useStore((s) => s.sel);
  const types = useStore((s) => s.types);
  const selectedId = useStore((s) => s.selectedId);
  const selectedRow = useStore((s) => s.selectedRow);
  const [limit, setLimit] = useState(TOP);
  const { blocks, consumers, window: w } = data;
  // The server ranks the whole window. A filter, or more rows than the server sent, is computed here.
  const local = sel !== undefined || (limit > TOP && consumers[mode].total > consumers[mode].rows.length);
  const { rows, total } = useMemo(
    () => (local ? consumersOf(blocks, mode, { sizeTokens: w.sizeTokens }, limit, (b) => inSelection(b, sel)) : consumers[mode]),
    [local, blocks, mode, w.sizeTokens, sel, consumers, limit],
  );
  const max = Math.max(1, rows[0]?.tokens ?? 1);
  const open = selectedId ? data.byId.get(selectedId) : undefined;
  const current = open ? consumerKey(open, mode)?.id : selectedRow?.mode === mode ? selectedRow.id : undefined;
  return (
    <section className="card" id="consumers" aria-labelledby="consumers-title">
      <header className="card-head">
        <h2 id="consumers-title">What’s using the context</h2>
        <div className="segmented" role="group" aria-label="Group by">
          {MODES.map((m) => (
            <button key={m.mode} type="button" aria-pressed={mode === m.mode} onClick={() => setState({ mode: m.mode })}>{m.label}</button>
          ))}
        </div>
      </header>
      <div className="consumer-filter" data-testid="consumer-filter">
        {sel ? (
          <>
            Showing{" "}
            <button type="button" className="chip" onClick={() => setState({ sel: undefined })} aria-label={`Clear the filter: ${selectionLabel(sel)}`} data-testid="clear-selection">
              {selectionLabel(sel)} <span aria-hidden="true">×</span>
            </button>
          </>
        ) : mode === "server" ? "Tool calls and tool specs, by MCP server" : mode === "tool" ? "Tool calls and their results, by tool" : "Everything in the window, largest first"}
      </div>
      {rows.length === 0 ? (
        <p className="empty">Nothing in the window matches.</p>
      ) : (
        <ol className="consumers" data-testid="consumers">
          {rows.slice(0, limit).map((c, i) => (
            <Row key={c.id} c={c} rank={i + 1} max={max} current={c.id === current} name={consumerName(c, types)} onOpen={() => goRow(data.id, getState().mode, c.id)} />
          ))}
        </ol>
      )}
      <footer className="card-foot">
        {total > TOP && (
          <button type="button" className="btn" onClick={() => setLimit(limit === TOP ? PAGE : limit < total ? limit + PAGE : TOP)}>
            {limit === TOP ? `Show ${total > PAGE ? `${PAGE} of ${total}` : `all ${total}`}` : limit < total ? `Show ${Math.min(PAGE, total - limit)} more` : `Show top ${TOP}`}
          </button>
        )}
        <ProvenanceLegend />
      </footer>
    </section>
  );
}

export function Consumers(): JSX.Element | null {
  const data = useStore((s) => s.data);
  return data ? <Body data={data} /> : null;
}
