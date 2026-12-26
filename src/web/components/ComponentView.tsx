// The views of a component: a steering file, a skill or the system instructions (content once and
// when it loaded), a hook (its runs), an MCP server (spec size against use) and the unattributed
// tokens (reported against found).
import type { JSX } from "react";
import { isCallBlock } from "../../core/ledger/consumers.js";
import type { Block, ComponentDetail, Consumer } from "../../core/types.js";
import { fetchComponent, go, goRow } from "../lib/api.js";
import { fmtTokens } from "../lib/format.js";
import { useNumberStyle, useStore } from "../lib/store.js";
import { Num } from "./common.js";
import { ContentBody, LoadState, useLoad, useReveal } from "./Content.js";
import { BlockDetails, BlockTable, Cost } from "./InspectorParts.js";

const CATEGORY: Record<string, string> = {
  kiroInstructions: "System instructions", toolSpecs: "Built-in tool specs", mcpTools: "MCP tool specs", agentsIndex: "Agents index", skillsIndex: "Skills index", powersIndex: "Powers index", steering: "Steering files", skills: "Skills", memory: "Memory", workspace: "Workspace context", attachedFiles: "Attached files", history: "Conversation", toolIO: "Tool calls and results", other: "Other",
};

function Loads({ c }: { c: ComponentDetail }): JSX.Element | null {
  const loads = c.loads;
  if (loads.length === 0) return null;
  const at = (l: (typeof loads)[number]): string => (l.turnIndex === 0 ? "at startup" : `in turn ${l.turnIndex}`);
  if (loads.length === 1) return <p className="muted" data-testid="loads">{`Loaded ${at(loads[0]!)}${loads[0]!.turnIndex === 0 ? " and sent with every request" : ""}.${loads[0]!.inWindow ? "" : " It is no longer in the window."}`}</p>;
  return (
    <>
      <h4>Loaded {loads.length} times</h4>
      <table className="list-table" data-testid="loads">
        <thead><tr><th>When</th><th>In the window</th><th className="r">Tokens</th></tr></thead>
        <tbody>
          {loads.map((l, i) => (
            <tr key={l.blockId ?? i}>
              <td>{l.turnIndex === 0 ? "Startup" : `Turn ${l.turnIndex}`}</td>
              <td>{l.inWindow ? "yes" : "no"}</td>
              <td className="r"><Num value={fmtTokens(l.tokens)} p={c.provenance} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Bar({ label, value, max, group }: { label: string; value: number; max: number; group: string }): JSX.Element {
  return (
    <div className="versus">
      <span>{label}</span>
      <span className="versus-track"><span data-group={group} style={{ width: `${Math.max(1, (value / max) * 100)}%` }} /></span>
      <Num value={fmtTokens(value)} p="estimated" />
    </div>
  );
}

function Server({ d, calls }: { d: NonNullable<ComponentDetail["server"]>; calls: Block[] }): JSX.Element {
  const max = Math.max(1, d.specTokens ?? 0, d.callTokens);
  return (
    <>
      <h4>Spec size against use</h4>
      {d.specTokens !== null && <Bar label="Specs it loaded" value={d.specTokens} max={max} group="always-on" />}
      <Bar label={`${d.calls} ${d.calls === 1 ? "call" : "calls"}`} value={d.callTokens} max={max} group="tool-io" />
      <p className="muted" data-testid="server-note">
        Kiro CLI reports one spec size for all MCP servers together: <Num value={fmtTokens(d.allServersSpecTokens)} p="estimated" /> tokens, sent with every request. {d.specTokens === null ? "It does not say how much of that is this server." : "The size of one tool is known only when the session loaded it."}
      </p>
      <h4>Tools seen in this session</h4>
      <table className="list-table" data-testid="server-tools">
        <thead><tr><th>Tool</th><th>Used</th><th className="r">Spec tokens</th></tr></thead>
        <tbody>
          {d.tools.map((t) => (
            <tr key={t.name}>
              <td><code>{t.name}</code></td>
              <td>{t.calls === 0 ? "never" : `${t.calls}×`}</td>
              <td className="r">{t.specTokens === null ? <span className="muted">not reported</span> : <Num value={fmtTokens(t.specTokens)} p="estimated" />}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {calls.length > 0 && (
        <>
          <h4>Calls</h4>
          <BlockTable blocks={calls} what="Call" />
        </>
      )}
    </>
  );
}

function Hook({ session, d }: { session: string; d: NonNullable<ComponentDetail["hook"]> }): JSX.Element {
  const trigger = d.runs.find((r) => r.trigger)?.trigger;
  return (
    <>
      <h4>Definition</h4>
      <dl className="facts" data-testid="hook-definition">
        <div><dt>Action</dt><dd>{d.actionType === "runCommand" ? "Runs a command" : (d.actionType ?? "not recorded by Kiro CLI")}</dd></div>
        <div><dt>Trigger</dt><dd>{trigger ? `${trigger}, from its name` : "not recorded by Kiro CLI"}</dd></div>
        <div><dt>Command and output</dt><dd>not recorded by Kiro CLI</dd></div>
      </dl>
      <h4>{d.runs.length === 1 ? "1 run" : `${d.runs.length} runs`}</h4>
      <table className="list-table" data-testid="hook-runs">
        <thead><tr><th>Turn</th><th>Nearest call, inferred</th><th>Status</th></tr></thead>
        <tbody>
          {d.runs.map((r) => (
            <tr key={r.blockId}>
              <td>{`T${r.turnIndex}`}</td>
              <td>{r.callId ? <button type="button" className="linklike" onClick={() => go(session, r.callId)}><code>{r.callTitle}</code></button> : "—"}</td>
              <td>{r.status ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Unattributed({ d }: { d: NonNullable<ComponentDetail["unattributed"]> }): JSX.Element {
  if (!d.split) {
    return (
      <>
        <h4>Why it is not split yet</h4>
        <p>Kiro CLI writes the split of the window when a turn ends. Until the first turn ends, the viewer knows the total and the conversation, and shows the rest as one part.</p>
        <p>It holds the system instructions, the tool specs, the steering files and the indexes. Details, Startup budget shows the split of an earlier session as a preview.</p>
      </>
    );
  }
  return (
    <>
      <h4>Why it is not split</h4>
      <p>Kiro CLI reports a total for each category, but no size for each item in it. When the items that this viewer finds add up to less than the total, the rest is shown here.</p>
      {d.parts.length > 0 && (
        <table className="list-table" data-testid="unattributed-parts">
          <thead><tr><th>Category</th><th className="r">Reported</th><th className="r">Found</th><th className="r">Left over</th></tr></thead>
          <tbody>
            {d.parts.map((p) => (
              <tr key={p.category}>
                <td>{CATEGORY[p.category] ?? p.category}</td>
                <td className="r"><Num value={fmtTokens(p.reported)} p="derived" /></td>
                <td className="r"><Num value={fmtTokens(p.found)} p="estimated" /></td>
                <td className="r"><Num value={fmtTokens(p.left)} p="estimated" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

export function ComponentView({ sessionId, row, blocks }: { sessionId: string; row: Consumer; blocks: Block[] }): JSX.Element {
  useNumberStyle();
  const [show, reveal] = useReveal(`component:${sessionId}/${row.id}`);
  const usage = useStore((s) => s.data?.usage.length ?? 0);
  // Read again when a request ends or a block joins, because the loads and the sizes can change then.
  const load = useLoad(`${sessionId}/${row.id}`, `${sessionId}/${row.id}|${show}|${blocks.length}|${usage}`, () => fetchComponent(sessionId, row.id, { reveal: show }));
  const c = load.state === "ok" ? load.body : undefined;
  const calls = blocks.filter((b) => isCallBlock(b) && b.call?.server);
  const first = blocks[0];
  return (
    <>
      {row.kind === "hook" && row.tokens === 0 ? <p className="cost" data-testid="cost"><span>Size not recorded by Kiro CLI</span></p> : <Cost tokens={row.tokens} p={row.provenance} detail={row.kind === "server" ? "with its calls" : first?.request === 0 ? "sent with every request" : ""} />}
      {row.hint && row.kind !== "unattributed" && <p className={row.hint.level === "warn" ? "reason" : "tip"}>{row.hint.text}</p>}
      <LoadState load={load} />
      {c && (
        <>
          {c.server && <Server d={c.server} calls={calls} />}
          {c.hook && <Hook session={sessionId} d={c.hook} />}
          {c.unattributed && <Unattributed d={c.unattributed} />}
          {c.content && (
            <div data-testid="insp-content">
              <ContentBody body={c.content} native="markdown" reveal={reveal} showAll={() => undefined} />
            </div>
          )}
          {!c.server && !c.hook && !c.unattributed && <Loads c={c} />}
        </>
      )}
      {row.id === "specs:mcp" && <McpServers sessionId={sessionId} />}
      {first && row.kind !== "server" && <BlockDetails block={blocks.find((b) => b.id === c?.contentBlockId) ?? first} />}
    </>
  );
}

/** The servers that this session used, from the row of the shared spec total. */
function McpServers({ sessionId }: { sessionId: string }): JSX.Element {
  const rows = useStore((s) => s.data?.consumers.server.rows);
  const servers = (rows ?? []).filter((r) => r.kind === "server");
  return (
    <>
      <h4>Servers this session used</h4>
      {servers.length === 0 ? (
        <p className="muted">None. Kiro CLI does not list the servers that were never called.</p>
      ) : (
        <ul className="hook-list" data-testid="used-servers">
          {servers.map((s) => (
            <li key={s.id}>
              <button type="button" className="linklike" onClick={() => goRow(sessionId, "server", s.id)}>{s.name}</button> {s.calls === 1 ? "1 call" : `${s.calls} calls`}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
