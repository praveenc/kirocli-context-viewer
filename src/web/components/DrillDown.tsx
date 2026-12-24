// The drill-down drawer (FR-8): one block's numbers with provenance, then its content as text.
import { useEffect, useRef, useState, type JSX, type ReactNode } from "react";
import type { Block } from "../../core/types.js";
import type { BlockContent } from "../../core/types.js";
import { fetchContent, fetchSpill, go, openSub } from "../lib/api.js";
import { fmtInt, fmtMs, fmtPct, fmtTokens, GROUP_LABEL, STATUS_LABEL } from "../lib/format.js";
import { useNumberStyle, useStore } from "../lib/store.js";
import { Num, Prov, TypeBadge } from "./common.js";
import { Icon } from "./Icon.js";
import { JsonView, markRedactions } from "./JsonView.js";
import "./drill.css";

/** Blocks and spill files the user chose to reveal. In memory only: gone on reload. */
const revealed = new Set<string>();

const META_FIELDS: [string, string][] = [
  ["tool", "Tool"],
  ["server", "Server"],
  ["skill", "Skill"],
  ["agent", "Agent"],
  ["reason", "Reason"],
  ["exitCode", "Exit code"],
  ["durationMs", "Duration"],
  ["spill", "Spill file"],
  ["eventType", "Event type"],
  ["docId", "Document"],
];

type Load = { state: "loading" } | { state: "error"; message: string } | { state: "ok"; body: BlockContent };

function useLoad(key: string, run: () => Promise<BlockContent>): Load {
  const [res, setRes] = useState<{ key: string; load: Load }>({ key, load: { state: "loading" } });
  useEffect(() => {
    let live = true;
    run().then(
      (body) => live && setRes({ key, load: { state: "ok", body } }),
      (e: unknown) => live && setRes({ key, load: { state: "error", message: (e as Error).message } }),
    );
    return () => {
      live = false;
    };
  }, [key]);
  return res.key === key ? res.load : { state: "loading" };
}

function Content({ body, reveal }: { body: BlockContent; reveal: () => void }): JSX.Element {
  let view: ReactNode = null;
  if (body.contentType === "json") {
    try {
      view = <JsonView value={JSON.parse(body.content) as unknown} />;
    } catch {
      view = <pre className="content-text">{markRedactions(body.content)}</pre>;
    }
  } else if (body.content !== "") {
    view = <pre className="content-text">{markRedactions(body.content)}</pre>;
  }
  return (
    <>
      {body.note && <p className="note">{body.note}</p>}
      {body.redacted && (
        <div className="note warn-note drill-actions" data-testid="redaction-note">
          <span>{`${body.findings.length} secret value${body.findings.length === 1 ? "" : "s"} masked.`}</span>
          <button type="button" className="btn" data-testid="reveal" onClick={reveal}>
            Reveal secrets in this block
          </button>
        </div>
      )}
      {view}
    </>
  );
}

function Spill({ url, name }: { url: string; name: string }): JSX.Element {
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const key = "spill:" + url;
  return (
    <div className="drill-sub">
      {!open ? (
        <button type="button" className="drill-link" data-testid="open-spill" onClick={() => setOpen(true)}>
          Open the full tool output (not in the window)
        </button>
      ) : (
        <SpillBody key={key + tick} url={url} name={name} reveal={() => (revealed.add(key), setTick(tick + 1))} />
      )}
    </div>
  );
}

function SpillBody({ url, name, reveal }: { url: string; name: string; reveal: () => void }): JSX.Element {
  const load = useLoad(url + (revealed.has("spill:" + url) ? "?r" : ""), () => fetchSpill(url, revealed.has("spill:" + url)));
  return (
    <div data-testid="spill">
      <h3>{name}</h3>
      {load.state === "loading" && <p className="drill-loading">Loading…</p>}
      {load.state === "error" && <p className="note warn-note" role="alert">{load.message}</p>}
      {load.state === "ok" && <Content body={load.body} reveal={reveal} />}
    </div>
  );
}

export function DrillDown(): JSX.Element | null {
  useNumberStyle();
  const selectedId = useStore((s) => s.selectedId);
  const sessionId = useStore((s) => s.currentId);
  const block = useStore((s): Block | undefined => (s.selectedId ? (s.data?.byId.get(s.selectedId) ?? s.sub?.blocks.find((b) => b.id === s.selectedId)) : undefined));
  const def = useStore((s) => (block ? s.types.get(block.type) : undefined));
  const [tick, setTick] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);
  const open = !!(block && sessionId);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && sessionId) go(sessionId);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, selectedId, sessionId]);

  const rkey = sessionId && selectedId ? `${sessionId}/${selectedId}` : "";
  const isRevealed = revealed.has(rkey);
  const load = useLoad(`${rkey}|${isRevealed}|${block?.inWindow}`, () => (sessionId && selectedId ? fetchContent(sessionId, selectedId, isRevealed) : Promise.reject(new Error("no block"))));
  void tick;
  if (!block || !sessionId) return null;

  const scope = block.scope === "main" ? "main" : `sub-agent ${block.scope.agent}`;
  const titleId = "drilldown-title";
  const meta = META_FIELDS.filter(([k]) => block.meta[k] !== undefined);
  const subId = block.type === "subagent.exchange" ? block.meta.subExecutionId : undefined;
  return (
    <aside className="drawer drill" role="dialog" aria-modal="false" aria-labelledby={titleId} data-testid="drilldown">
      <header className="drawer-head">
        <h2 id={titleId}>{block.title}</h2>
        {def && <TypeBadge def={def} />}
        <button type="button" className="btn" ref={closeRef} onClick={() => go(sessionId)} aria-label="Close drill-down" data-testid="dd-close">
          <Icon name="x" size={14} /> Close
        </button>
      </header>
      <div className="drawer-body">
        {!block.inWindow && <p className="note warn-note">This block was evicted: it is no longer in the context window.</p>}
        <dl className="meta-grid">
          <dt>Block id</dt>
          <dd>{block.id}</dd>
          <dt>Type</dt>
          <dd>{def?.label ?? block.type}</dd>
          <dt>Group</dt>
          <dd>{GROUP_LABEL[block.group] ?? block.group}</dd>
          <dt>Category</dt>
          <dd>{block.category}</dd>
          <dt>Status</dt>
          <dd>{block.status ? (STATUS_LABEL[block.status] ?? block.status) : "—"}</dd>
          <dt>Turn</dt>
          <dd>{block.turnIndex ?? "—"}</dd>
          <dt>Scope</dt>
          <dd>{scope}</dd>
          <dt>Characters</dt>
          <dd data-testid="dd-chars"><Num value={fmtInt(block.chars)} p={block.provenance.chars} /></dd>
          <dt>Tokens</dt>
          <dd data-testid="dd-tokens"><Num value={fmtTokens(block.tokens)} p={block.provenance.tokens} /></dd>
          <dt>% of window</dt>
          <dd><span data-testid="dd-pct-window">{fmtPct(block.pctOfWindow)}</span> <Prov p={block.provenance.tokens} /></dd>
          <dt>% of used</dt>
          <dd><span data-testid="dd-pct-used">{fmtPct(block.pctOfUsed)}</span> <Prov p={block.provenance.tokens} /></dd>
          {meta.map(([k, label]) => (
            <MetaRow key={k} label={label} value={k === "durationMs" ? fmtMs(Number(block.meta[k])) : String(block.meta[k])} />
          ))}
        </dl>
        {typeof subId === "string" && (
          <div className="drill-actions">
            <button type="button" className="btn" onClick={() => openSub(subId)}>
              Open sub-agent run
            </button>
          </div>
        )}
        {load.state === "loading" && <p className="drill-loading" role="status">Loading content…</p>}
        {load.state === "error" && <p className="note warn-note" role="alert" data-testid="dd-error">{load.message}</p>}
        {load.state === "ok" && (
          <div data-testid="dd-content">
            <Content body={load.body} reveal={() => (revealed.add(rkey), setTick((t) => t + 1))} />
            {load.body.spill && <Spill key={load.body.spill.url} url={load.body.spill.url} name={load.body.spill.name} />}
          </div>
        )}
      </div>
    </aside>
  );
}

function MetaRow({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  );
}
