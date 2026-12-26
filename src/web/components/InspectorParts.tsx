// Parts that every inspector view shares: the header with its breadcrumb and cost, the tables of
// blocks and calls, and the collapsed block details.
import type { JSX, ReactNode } from "react";
import type { Block, Provenance } from "../../core/types.js";
import { isBad } from "../../core/ledger/consumers.js";
import { go, openSub } from "../lib/api.js";
import { fmtInt, fmtMs, fmtPct, fmtShare, fmtTokens, GROUP_LABEL, STATUS_LABEL } from "../lib/format.js";
import { typeOf, useStore } from "../lib/store.js";
import { Num } from "./common.js";

export interface Crumb {
  text: string;
  onClick?: () => void;
}

export function Breadcrumb({ crumbs }: { crumbs: Crumb[] }): JSX.Element {
  return (
    <nav className="crumbs" aria-label="Breadcrumb" data-testid="breadcrumb">
      <ol>
        {crumbs.map((c, i) => (
          <li key={i}>{c.onClick ? <button type="button" className="linklike" onClick={c.onClick}>{c.text}</button> : <span aria-current={i === crumbs.length - 1 ? "true" : undefined}>{c.text}</span>}</li>
        ))}
      </ol>
    </nav>
  );
}

/** The one large number of a view: its token cost. */
export function Cost({ tokens, p, detail }: { tokens: number; p: Provenance; detail: ReactNode }): JSX.Element {
  const size = useStore((s) => s.data?.window.sizeTokens ?? 0);
  return (
    <p className="cost" data-testid="cost">
      <b><Num value={fmtTokens(tokens)} p={p} /></b>
      <span>tokens, {fmtShare(size > 0 ? (tokens / size) * 100 : 0)} of the window{detail && <>, {detail}</>}</span>
    </p>
  );
}

function StatusTag({ block }: { block: Block }): JSX.Element {
  const st = block.status ?? "none";
  return <span className={isBad(block) ? "status bad" : "status"} data-status={st}>{STATUS_LABEL[st] ?? st}</span>;
}

export function turnLabel(turn: number | undefined, request?: number): string {
  return request === 0 || turn === undefined || turn === 0 ? "startup" : `turn ${turn}`;
}

const LIST_MAX = 200;

/** A list of blocks or calls. For a call, the tokens are those of the call and its result. */
export function BlockTable({ blocks, tokens, what }: { blocks: Block[]; tokens?: Map<string, number>; what: string }): JSX.Element {
  const session = useStore((s) => s.data?.id) ?? "";
  const types = useStore((s) => s.types);
  const rows = blocks.slice(0, LIST_MAX);
  const status = rows.some((b) => b.status !== undefined);
  return (
    <>
      <table className="list-table">
        <thead>
          <tr><th>Turn</th><th>{what}</th>{status && <th>Status</th>}<th className="r">Tokens</th></tr>
        </thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.id} data-testid="list-row" data-block={b.id} onClick={() => go(session, b.id)}>
              <td>{b.request === 0 || b.turnIndex === undefined ? "Start" : `T${b.turnIndex}`}</td>
              <td>
                <button type="button" className="linklike" onClick={(e) => { e.stopPropagation(); go(session, b.id); }}>
                  {b.call ? <code>{b.call.target || b.call.tool}</code> : b.title || typeOf(types, b.type).label}
                </button>
              </td>
              {status && <td>{b.status ? <StatusTag block={b} /> : "—"}</td>}
              <td className="r"><Num value={fmtTokens(tokens?.get(b.id) ?? b.tokens)} p={b.provenance.tokens} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {blocks.length > rows.length && <p className="muted">{`The first ${LIST_MAX} of ${blocks.length.toLocaleString("en-US")}. The rest are under Details, All blocks.`}</p>}
    </>
  );
}

const META_FIELDS: [string, string][] = [
  ["tool", "Tool"], ["server", "MCP server"], ["skill", "Skill"], ["agent", "Agent"], ["model", "Model"], ["reason", "Reason"], ["exitCode", "Exit code"], ["durationMs", "Duration"], ["spill", "Spill file"], ["eventType", "Event type"], ["docId", "Document"], ["uri", "File"],
];

/** Everything about a block that is not its content. Collapsed: the inspector opens on content. */
export function BlockDetails({ block, title = "Block details" }: { block: Block; title?: string }): JSX.Element {
  const types = useStore((s) => s.types);
  const sub = block.scope === "main" ? undefined : block.scope;
  const rows: [string, ReactNode, string?][] = [
    ["Block id", <code key="id">{block.id}</code>],
    ["Type", typeOf(types, block.type).label],
    ["Group", GROUP_LABEL[block.group] ?? block.group],
    ["Category", block.category],
    ["Status", STATUS_LABEL[block.status ?? "none"] ?? block.status],
    ["Scope", sub ? `sub-agent ${sub.agent}` : "main"],
    ["Turn", block.turnIndex ?? "startup"],
    ["Request", block.request === undefined ? "—" : block.request === 0 ? "startup" : `${block.request}${block.requestIndex ? `, number ${block.requestIndex} of its turn` : ""}`],
    ["Characters", <><Num value={fmtInt(block.chars)} p={block.provenance.chars} /> ({block.provenance.chars})</>, "insp-chars"],
    ["Tokens", <><Num value={fmtTokens(block.tokens)} p={block.provenance.tokens} /> ({block.provenance.tokens})</>, "insp-tokens"],
    ["% of window", fmtPct(block.pctOfWindow), "insp-pct-window"],
    ["% of used", fmtPct(block.pctOfUsed), "insp-pct-used"],
    ...META_FIELDS.filter(([k]) => block.meta[k] !== undefined).map(([k, label]): [string, ReactNode] => [label, k === "durationMs" ? fmtMs(Number(block.meta[k])) : String(block.meta[k])]),
  ];
  return (
    <details className="block-details" data-testid="block-details">
      <summary>{title}</summary>
      <dl>
        {rows.map(([k, v, id]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd data-testid={id}>{v}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** A block that left the window. */
export function EvictedNote({ block }: { block: Block }): JSX.Element | null {
  return block.inWindow ? null : <p className="note">This block was evicted: it is no longer in the context window.</p>;
}

export function OpenRun({ block }: { block: Block }): JSX.Element | null {
  const id = block.meta.subExecutionId;
  if (typeof id !== "string") return null;
  return <button type="button" className="btn" data-sub={id} onClick={() => openSub(id)}>Open sub-agent run</button>;
}
