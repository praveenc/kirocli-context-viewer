// The block list (FR-5): one virtualized row per block in window order, with the filters above it.
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from "react";
import type { Block } from "../../core/types.js";
import { closeSub, openItem, openSub } from "../lib/api.js";
import { fmtInt, fmtPct, fmtTokens, STATUS_LABEL } from "../lib/format.js";
import { filterBlocks, getState, typeOf, useNumberStyle, useStore } from "../lib/store.js";
import { Num, Panel, Prov, TypeBadge } from "./common.js";
import { Filters } from "./Filters.js";
import "./list.css";

const ROW_H = 32;
const HEAD_H = 28;

function subIdOf(b: Block): string | undefined {
  const v = b.meta.subExecutionId;
  return typeof v === "string" ? v : undefined;
}

export function BlockList(): JSX.Element | null {
  useNumberStyle();
  const data = useStore((s) => s.data);
  const sub = useStore((s) => s.sub);
  const types = useStore((s) => s.types);
  const filters = useStore((s) => s.filters);
  const selectedId = useStore((s) => s.selectedId);
  const scrollRef = useRef<HTMLDivElement>(null);
  const openedHere = useRef<string | undefined>(undefined);
  const [active, setActive] = useState(0);
  const [cached, setCached] = useState<{ id: string; blocks: Block[] }>();

  // One sub-agent run selected in the scope filter: list that run's own ledger. Closing the
  // view of the run closes the stream, so the list keeps the last blocks it received.
  const subScope = filters.scopes.length === 1 && filters.scopes[0] !== "main" ? filters.scopes[0]! : undefined;
  useEffect(() => {
    if (subScope) {
      if (getState().sub?.id !== subScope) openSub(subScope, false);
      openedHere.current = subScope;
    } else if (openedHere.current) {
      if (getState().sub?.id === openedHere.current) closeSub();
      openedHere.current = undefined;
    }
  }, [subScope]);
  useEffect(
    () => () => {
      if (openedHere.current && getState().sub?.id === openedHere.current && !getState().subId) closeSub();
    },
    [],
  );
  useEffect(() => {
    if (subScope && sub && sub.id === subScope) setCached({ id: sub.id, blocks: sub.blocks });
  }, [sub, subScope]);

  const source = useMemo<Block[]>(() => {
    if (subScope) {
      if (sub && sub.id === subScope) return sub.blocks;
      return cached && cached.id === subScope ? cached.blocks : [];
    }
    return data?.blocks ?? [];
  }, [data?.blocks, sub, subScope, cached]);
  const rows = useMemo(() => filterBlocks(source, filters), [source, filters]);

  const virt = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_H,
    overscan: 12,
    scrollMargin: HEAD_H,
  });

  if (!data) return null;
  const sessionId = data.id;

  function focusRow(index: number): void {
    const i = Math.max(0, Math.min(rows.length - 1, index));
    setActive(i);
    virt.scrollToIndex(i);
    requestAnimationFrame(() => scrollRef.current?.querySelector<HTMLElement>(`[data-index="${i}"]`)?.focus());
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>, b: Block, i: number): void {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openItem(sessionId, b);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      focusRow(i + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusRow(i - 1);
    }
  }

  return (
    <Panel title="Blocks" id="blocks">
      <Filters shown={rows.length} total={source.length} />
      <div className="rows" ref={scrollRef} data-testid="block-rows">
        <div className="rows-wrap" role="grid" aria-label="Blocks in window order" aria-rowcount={rows.length + 1}>
          <div className="row row-head" role="row" aria-rowindex={1}>
            <span role="columnheader">Type</span>
            <span role="columnheader">Title</span>
            <span role="columnheader">Status</span>
            <span role="columnheader" className="r">Characters</span>
            <span role="columnheader" className="r">Tokens</span>
            <span role="columnheader" className="r">% window</span>
            <span role="columnheader" className="r">% used</span>
            <span role="columnheader" className="r">Turn</span>
            <span role="columnheader">Scope</span>
          </div>
          {rows.length === 0 && (
            <p className="empty" role="row">
              <span role="gridcell">No blocks match.</span>
            </p>
          )}
          <div
            className="rows-body"
            role="rowgroup"
            ref={(el) => {
              if (el) el.style.height = `${virt.getTotalSize()}px`;
            }}
          >
            {virt.getVirtualItems().map((v) => {
              const b = rows[v.index]!;
              const def = typeOf(types, b.type);
              const selected = b.id === selectedId;
              const run = subIdOf(b);
              const isSub = b.scope !== "main";
              return (
                <div
                  key={b.id}
                  role="row"
                  aria-rowindex={v.index + 2}
                  aria-selected={selected}
                  tabIndex={v.index === active ? 0 : -1}
                  data-index={v.index}
                  data-block={b.id}
                  data-type={b.type}
                  data-status={b.status ?? "none"}
                  data-turn={b.turnIndex ?? ""}
                  className={`row${selected ? " sel" : ""}${b.inWindow ? "" : " evicted"}`}
                  ref={(el) => {
                    if (el) el.style.transform = `translateY(${v.start - HEAD_H}px)`;
                  }}
                  onClick={() => openItem(sessionId, b)}
                  onFocus={() => setActive(v.index)}
                  onKeyDown={(e) => onKey(e, b, v.index)}
                >
                  <span role="gridcell">
                    <TypeBadge def={def} />
                  </span>
                  <span role="gridcell" className="title" title={b.title}>
                    <span className="title-text">{b.title}</span>
                    {!b.inWindow && <span className="badge evicted"> evicted</span>}
                    {run && (
                      <button
                        type="button"
                        className="btn small open-run"
                        onClick={(e) => {
                          e.stopPropagation();
                          openSub(run);
                        }}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        Open run
                      </button>
                    )}
                  </span>
                  <span role="gridcell">{b.status ? <span className={`badge ${b.status}`}>{STATUS_LABEL[b.status] ?? b.status}</span> : <span className="muted">—</span>}</span>
                  <span role="gridcell" className="r">
                    <Num value={fmtInt(b.chars)} p={b.provenance.chars} />
                  </span>
                  <span role="gridcell" className="r">
                    <Num value={fmtTokens(b.tokens)} p={b.provenance.tokens} />
                  </span>
                  <span role="gridcell" className="r">{isSub ? "—" : <>{fmtPct(b.pctOfWindow)} <Prov p={b.provenance.tokens} /></>}</span>
                  <span role="gridcell" className="r">{fmtPct(b.pctOfUsed)} <Prov p={b.provenance.tokens} /></span>
                  <span role="gridcell" className="r">{b.turnIndex ?? "—"}</span>
                  <span role="gridcell" className="scope">{b.scope === "main" ? "main" : b.scope.agent}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Panel>
  );
}
