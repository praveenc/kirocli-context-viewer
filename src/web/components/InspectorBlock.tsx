// One block in the inspector: what it costs, why it is there, what is inside it and its content.
import { useMemo, type JSX, type ReactNode } from "react";
import { isBad, isCallBlock } from "../../core/ledger/consumers.js";
import type { Block } from "../../core/types.js";
import { fmtChars, fmtMs, fmtPct, fmtTokens, plural, STATUS_LABEL } from "../lib/format.js";
import { openRequest, openTurn, turnName, useMoment } from "../lib/moment.js";
import { open } from "../lib/nav.js";
import { partColor } from "../lib/parts.js";
import { useStore } from "../lib/store.js";
import { Bar, BlockRow, Gly, Nums, shareOf, Size, Tok } from "./common.js";
import { BlockBody } from "./Content.js";

/** A result at least this share of the used window gets a note on why it is big. */
const BIG = 0.05;

function Note({ label, children, testId }: { label: ReactNode; children: ReactNode; testId?: string }): JSX.Element {
  return <div className="why" data-testid={testId}><b>{label}</b> {children}</div>;
}

function Reason({ b }: { b: Block }): JSX.Element | null {
  if (!isBad(b)) return null;
  const st = b.status!;
  const mark = st === "failed" || st === "denied" ? <span className={st === "failed" ? "ico-f" : "ico-d"}><Gly k={st} />{st === "failed" ? "Failed" : "Denied"}</span> : "Cancelled";
  return <Note label={mark} testId="reason">{b.call?.reason ?? "Kiro CLI recorded no reason. The result may say more."}</Note>;
}

function Inside({ b }: { b: Block }): JSX.Element | null {
  const m = useMoment();
  const items = m.children.get(b.id);
  if (!items?.length) return null;
  const unused = items.filter((c) => c.unused);
  const max = Math.max(1, ...items.map((c) => c.tokens));
  const detail = `${plural(items.reduce((s, c) => s + c.count, 0), "part")}${unused.length ? `, ${unused.reduce((s, c) => s + c.count, 0)} never used (${fmtTokens(unused.reduce((s, c) => s + c.tokens, 0))})` : ""}`;
  return (
    <>
      <h3>Inside the block <span>{detail}</span></h3>
      {items.slice().sort((x, y) => y.tokens - x.tokens).map((c, i) => (
        <div key={`${c.name}${i}`} className="li part" data-testid="inside-part">
          <span className="n">
            {c.name}
            {c.server && <span className="est"> {c.server}</span>}
            {c.unused ? <span className="tag">never used</span> : c.calls ? <span className="est"> {plural(c.calls, "call")}</span> : c.loaded ? <span className="est"> loaded</span> : null}
          </span>
          <span className="v">~{fmtTokens(c.tokens)}</span>
          <Bar share={c.tokens / max} color={c.unused ? "var(--ink3)" : partColor(m.partOf(b))} />
        </div>
      ))}
    </>
  );
}

/** Why the viewer cannot name some tokens: what Kiro CLI reported against what the blocks hold. */
function Unattributed(): JSX.Element {
  const { data } = useMoment();
  const rows = data.window.categories.filter((c) => c.reportedChars - c.countedChars > 0);
  return (
    <>
      <p className="hint">{data.window.hasBreakdown ? "Kiro CLI reported more text than the viewer found in the session files. The difference is here, so that the total stays correct." : "Kiro CLI writes how the window splits at the end of a turn. Until then these tokens have no split."}</p>
      {data.window.hasBreakdown && rows.length > 0 && (
        <table className="list-table">
          <thead><tr><th>Category</th><th className="r">Reported</th><th className="r">Found</th></tr></thead>
          <tbody>{rows.map((c) => <tr key={c.id}><td>{c.id}</td><td className="r">{fmtChars(c.reportedChars)}</td><td className="r">{fmtChars(c.countedChars)}</td></tr>)}</tbody>
        </table>
      )}
      {data.window.hasBreakdown && rows.length > 0 && <p className="hint">In characters, at the last breakdown.</p>}
    </>
  );
}

const META: [string, string][] = [
  ["exitCode", "Exit code"], ["spill", "Full output"], ["uri", "Path"], ["skill", "Skill"], ["agent", "Sub-agent"], ["model", "Model"], ["hook", "Hook"], ["hookStatus", "Hook status"], ["eventType", "Event type"],
];

function Facts({ b, main }: { b: Block; main: boolean }): JSX.Element {
  const m = useMoment();
  const turn = m.turnOf(b);
  const prompt = m.data.turns.find((t) => t.index === turn)?.prompt;
  const rows: [string, ReactNode][] = [];
  if (main) {
    rows.push(["Turn", <><button type="button" className="lnk" onClick={() => openTurn(turn)}>{turnName(turn)}</button>{prompt && `: ${prompt}`}</>]);
    if (b.request !== undefined) rows.push(["Request", <button type="button" className="lnk" onClick={() => openRequest(m, b.request!)}>{b.request ? `Request ${b.request}` : "Startup"}</button>]);
  }
  if (b.call) rows.push(["Tool", <code>{b.call.tool}</code>]);
  if (b.call?.target) rows.push(["Argument", <code>{b.call.target}</code>]);
  if (b.meta.durationMs !== undefined) rows.push(["Duration", fmtMs(Number(b.meta.durationMs))]);
  for (const [k, label] of META) {
    if (b.meta[k] === undefined) continue;
    const v = String(b.meta[k]);
    rows.push([label, k === "spill" ? <><code>{v}</code><br /><span className="hint">On disk, not in the window.</span></> : k === "uri" ? <code>{v}</code> : v]);
  }
  rows.push(["Characters", <span data-testid="insp-chars"><Tok v={b.chars} p={b.provenance.chars} /></span>]);
  rows.push(["Block id", <code>{b.id}</code>]);
  return <dl className="kv">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

export function BlockView({ b, main }: { b: Block; main: boolean }): JSX.Element {
  const m = useMoment();
  const sub = useStore((s) => s.sub?.blocks);
  const { data } = m;
  const call = b.call ? (main ? m.byCall.get(b.call.id) : sub?.filter((x) => x.call?.id === b.call!.id))?.find(isCallBlock) : undefined;
  const made = call === b || call?.id === b.id ? (main ? (m.byCall.get(b.id) ?? []) : []).filter((x) => x.id !== b.id) : [];
  const isResult = b.call !== undefined && call?.id !== b.id;
  const same = useMemo(() => (main && isResult && b.hash && b.chars > 200 ? data.blocks.find((x) => x.hash === b.hash && x.id !== b.id && x.inWindow && (x.request ?? 0) < (b.request ?? 0)) : undefined), [data.blocks, b, main, isResult]);
  const hooks = useMemo(() => (main && call?.id === b.id ? data.blocks.filter((x) => x.meta.causedBy === b.id) : []), [data.blocks, b.id, call?.id, main]);
  const fix = main ? m.findings.find((f) => f.blocks.includes(b.id)) : undefined;
  const big = isResult && b.status === "ok" && !b.call!.limited && b.tokens >= m.step.used * BIG;
  const run = b.meta.subExecutionId;
  const at = (x: Block): Block => m.block(x.id) ?? x;
  return (
    <>
      <Nums items={main
        ? [["Tokens", <Size b={b} />], ["Of used", shareOf(b.tokens, m.step.used)], ["Of window", fmtPct(b.pctOfWindow)]]
        : [["Tokens", <Tok v={b.tokens} p={b.provenance.tokens} />], ["Characters", fmtChars(b.chars)]]} />
      {main && !b.inWindow && <Note label="Evicted">{b.evictedAt ? `It left the window by request ${b.evictedAt}.` : "It is no longer in the window."}</Note>}
      <Reason b={b} />
      {big && <Note label="Why it is big" testId="why-big">The call has no line range, maximum or filter, so the whole output stays in the window.</Note>}
      {same && <Note label="Repeated" testId="same-content">The same content was already in the window from {turnName(m.turnOf(same)).toLowerCase()}.</Note>}
      {fix && <Note label="Fix" testId="fix">{fix.fix}</Note>}
      {typeof run === "string" && main && <button type="button" className="btn" data-sub={run} data-testid="open-run" onClick={() => open({ k: "sub", id: run })}>Open sub-agent run</button>}
      {isResult && call && main && <><h3>The call that produced it</h3><BlockRow b={at(call)} /></>}
      {made.length > 0 && <><h3>What this call put in the window</h3>{made.map((x) => <BlockRow key={x.id} b={at(x)} />)}</>}
      {call?.id === b.id && made.length === 0 && main && <p className="hint">{b.status === "pending" ? "Running. The result has not arrived yet." : "Kiro CLI recorded no result for this call."}</p>}
      {hooks.length > 0 && (
        <div data-testid="call-hooks">
          <h3>Hooks that ran with it <span data-tip="Kiro CLI records that a hook ran, not which call it belongs to.">inferred</span></h3>
          {hooks.map((h) => <BlockRow key={h.id} b={at(h)} />)}
        </div>
      )}
      {b.type === "hook" && <p className="hint">Kiro CLI does not record how much text a hook adds.</p>}
      <Facts b={b} main={main} />
      {main && <Inside b={b} />}
      {b.type === "unattributed" ? <Unattributed /> : (
        <>
          <h3>{call?.id === b.id ? "Arguments" : "Content"}{b.status && !b.call && <span>{STATUS_LABEL[b.status]}</span>}</h3>
          <BlockBody key={`${b.id}${b.inWindow}${b.status}`} sessionId={data.id} block={b} testId="insp-content" />
        </>
      )}
    </>
  );
}
