// The inspector: the end point of every drill-down. It opens on the content of a tool call, a
// component, a message or a list of calls. Beside the chart on a wide screen, a bottom sheet on a
// narrow one.
import { useEffect, useMemo, useRef, type JSX, type ReactNode } from "react";
import { blocksOf, consumerKey, consumersOf } from "../../core/ledger/consumers.js";
import type { Block, Consumer, ConsumerMode } from "../../core/types.js";
import { go, goRow } from "../lib/api.js";
import { GROUP_LABEL } from "../lib/format.js";
import { getState, setState, typeOf, useNumberStyle, useStore, type SessionData } from "../lib/store.js";
import { CallView } from "./CallView.js";
import { ComponentView } from "./ComponentView.js";
import { consumerName } from "./Consumers.js";
import { BlockBody } from "./Content.js";
import { Icon } from "./Icon.js";
import { BlockDetails, BlockTable, Breadcrumb, Cost, EvictedNote, OpenRun, turnLabel, type Crumb } from "./InspectorParts.js";
import "./inspector.css";

const COMPONENTS = new Set(["system", "specs", "steering", "index", "memory", "workspace", "skill", "hook", "server", "unattributed"]);

const isCall = (b: Block): boolean => b.call !== undefined && b.call.id === b.id;

interface View {
  crumbs: Crumb[];
  title: ReactNode;
  body: JSX.Element;
}

/** Totals of one row, also when its blocks are no longer in the window. */
function rowOf(data: SessionData, mode: ConsumerMode, id: string): Consumer | undefined {
  return data.consumers[mode].rows.find((r) => r.id === id) ?? consumersOf(data.blocks, mode, { sizeTokens: data.window.sizeTokens }, 1, (b) => consumerKey(b, mode)?.id === id).rows[0];
}

function groupCrumb(row: Pick<Consumer, "group" | "mode">): Crumb {
  if (row.mode === "server") return { text: "MCP servers", onClick: () => setState({ mode: "server", sel: undefined }) };
  return { text: GROUP_LABEL[row.group] ?? row.group, onClick: () => setState({ sel: { k: "group", id: row.group } }) };
}

/** A call and its result, or one message. */
function useBlockView(data: SessionData, b: Block | undefined, all: Block[]): View | null {
  const types = useStore((s) => s.types);
  const mode = useStore((s) => s.mode);
  return useMemo(() => {
    if (!b) return null;
    // The row this block belongs to, in the grouping of the list; an item when that grouping leaves it out.
    const inMode = consumerKey(b, mode);
    const inItem = consumerKey(b, "item");
    const key = inMode ? { mode, ...inMode } : inItem ? { mode: "item" as const, ...inItem } : undefined;
    const main = b.scope === "main";
    const crumbs: Crumb[] = main ? [groupCrumb({ group: b.group, mode: key?.mode ?? "item" })] : [{ text: `Sub-agent ${b.scope === "main" ? "" : b.scope.agent}` }];
    const siblings = main && key ? blocksOf(all, key.mode, key.id, !b.inWindow).filter((x) => (b.call ? isCall(x) : x.type === b.type)) : [];
    const rowName = key ? (key.kind === "type" || key.id === `blocks:${key.name}` ? typeOf(types, key.name).label : key.name) : "";
    if (main && key) crumbs.push(siblings.length > 1 ? { text: rowName, onClick: () => goRow(data.id, key.mode, key.id) } : { text: rowName });
    const at = siblings.findIndex((x) => x.id === (b.call?.id ?? b.id)) + 1;
    if (siblings.length > 1 && at > 0) crumbs.push({ text: `${b.call ? "Call" : "Block"} ${at} of ${siblings.length}` });

    const call = b.call ? all.find((x) => x.id === b.call!.id) : undefined;
    if (call) {
      const result = all.find((x) => x.call?.id === call.id && x.id !== call.id);
      const sameAs = result?.hash && result.chars > 200 ? all.find((x) => x.hash === result.hash && x !== result && x.inWindow && (x.request ?? 0) < (result.request ?? 0)) : undefined;
      const hooks = all.filter((x) => x.meta.causedBy === call.id);
      return {
        crumbs,
        title: <><code>{call.call!.tool}</code> {call.call!.target}</>,
        body: <CallView key={call.id} sessionId={data.id} call={call} result={result} hooks={hooks} sameAs={sameAs} />,
      };
    }
    const label = typeOf(types, b.type).label;
    return {
      crumbs,
      title: b.group === "conversation" ? label : b.title || label,
      body: (
        <div key={b.id}>
          <Cost tokens={b.tokens} p={b.provenance.tokens} detail={turnLabel(b.turnIndex, b.request)} />
          <EvictedNote block={b} />
          <BlockBody sessionId={data.id} block={b} testId="insp-content" />
          <OpenRun block={b} />
          <BlockDetails block={b} />
        </div>
      ),
    };
  }, [data.id, b, all, mode, types]);
}

/** A component, or the list of calls or blocks behind one row. */
function useRowView(data: SessionData, ref: { mode: ConsumerMode; id: string } | undefined): View | { single: Block } | null {
  const types = useStore((s) => s.types);
  return useMemo(() => {
    if (!ref) return null;
    const row = rowOf(data, ref.mode, ref.id);
    const blocks = blocksOf(data.blocks, ref.mode, ref.id, !row);
    if (!row || blocks.length === 0) return blocks[0] ? { single: blocks[0] } : null;
    const name = consumerName(row, types);
    const crumbs = [groupCrumb(row), { text: name }];
    if (COMPONENTS.has(row.kind)) return { crumbs, title: name, body: <ComponentView key={row.id} sessionId={data.id} row={row} blocks={blocks} /> };
    const calls = blocks.filter(isCall);
    if (calls.length === 1 && blocks.every((b) => b.call?.id === calls[0]!.id)) return { single: calls[0]! };
    if (blocks.length === 1) return { single: blocks[0]! };
    const tokens = new Map<string, number>();
    for (const b of blocks) if (b.call) tokens.set(b.call.id, (tokens.get(b.call.id) ?? 0) + b.tokens);
    const reasons = [...new Set(calls.map((c) => (c.status === "ok" ? undefined : c.call!.reason)).filter((r) => r !== undefined))];
    const allCalls = calls.length > 0 && blocks.every((b) => b.call);
    return {
      crumbs,
      title: row.kind === "tool" || row.kind === "failures" || row.kind === "calls" ? <code>{name}</code> : name,
      body: (
        <div key={row.id}>
          <Cost tokens={row.tokens} p={row.provenance} detail={allCalls ? `${calls.length} calls` : `${blocks.length} blocks`} />
          {row.hint && <p className={row.hint.level === "warn" ? "reason" : "tip"}>{row.hint.text}</p>}
          {reasons.length > 0 && row.failedCalls > 0 && (
            <>
              <h4>{reasons.length === 1 ? "Reported reason" : "Reported reasons"}</h4>
              <ul className="hook-list" data-testid="reasons">{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
            </>
          )}
          <h4>{allCalls ? "Calls" : "Blocks"} <span className="muted">Select one to open it.</span></h4>
          <BlockTable blocks={allCalls ? calls : blocks} tokens={allCalls ? tokens : undefined} what={allCalls ? "Call" : "Block"} />
        </div>
      ),
    };
  }, [data, ref, types]);
}

function Body({ data }: { data: SessionData }): JSX.Element | null {
  useNumberStyle();
  const selectedId = useStore((s) => s.selectedId);
  const selectedRow = useStore((s) => s.selectedRow);
  const sub = useStore((s) => s.sub?.blocks);
  const closeRef = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLElement>(null);
  const rowView = useRowView(data, selectedRow);
  const inSub = selectedId !== undefined && !data.byId.has(selectedId) ? sub?.find((b) => b.id === selectedId) : undefined;
  const block = selectedId ? (data.byId.get(selectedId) ?? inSub) : rowView && "single" in rowView ? rowView.single : undefined;
  const blockView = useBlockView(data, block, inSub ? sub! : data.blocks);
  const view = blockView ?? (rowView && "body" in rowView ? rowView : null);
  const open = view !== null;
  const target = selectedId ?? (selectedRow ? `${selectedRow.mode}/${selectedRow.id}` : "");

  // Focus moves to the inspector when it opens and back to where it came from when it closes.
  useEffect(() => {
    if (!open) return;
    const from = document.activeElement;
    return () => {
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    if (box.current) box.current.scrollTop = 0;
    closeRef.current?.focus({ preventScroll: true });
  }, [open, target]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent): void => {
      const s = getState();
      if (e.key === "Escape" && !s.drawer && !s.pickerOpen && !(s.subId && s.data?.byId.has(s.selectedId ?? ""))) go(data.id);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, data.id]);

  if (!view) return null;
  return (
    <>
      <div className="sheet-scrim" onClick={() => go(data.id)} />
      <aside className="inspector" ref={box} aria-labelledby="inspector-title" data-testid="inspector">
        <header className="inspector-head">
          <Breadcrumb crumbs={view.crumbs} />
          <div className="inspector-title">
            <h3 id="inspector-title">{view.title}</h3>
            <button type="button" className="btn icon-btn" ref={closeRef} onClick={() => go(data.id)} aria-label="Close the inspector" data-testid="insp-close">
              <Icon name="x" size={16} />
            </button>
          </div>
        </header>
        <div className="inspector-body">{view.body}</div>
      </aside>
    </>
  );
}

export function Inspector(): JSX.Element | null {
  const data = useStore((s) => s.data);
  return data ? <Body data={data} /> : null;
}
