// Every block in the window as a table: the 15 largest first, then all of them as a virtual list.
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { useLayoutEffect, useMemo, useRef, useState, type JSX } from "react";
import type { Block } from "../../core/types.js";
import { fmtChars, fmtCredits, fmtTokens, plural } from "../lib/format.js";
import { turnName, useMoment, type Moment } from "../lib/moment.js";
import { clearFilter, open } from "../lib/nav.js";
import { partColor } from "../lib/parts.js";
import { useStore, type Focus, type Sel } from "../lib/store.js";
import { Prov, Seg, shareOf, Status, Sw, titleOf, Tok } from "./common.js";

const TOP = 15;
const ROW_PX = 34;

type Key = "turn" | "request" | "title" | "type" | "status" | "tokens" | "chars";
type GroupBy = "none" | "turn" | "part";
type Item = { block: Block } | { group: string; detail: string; tokens: number };

const COLS: { key: Key; label: string; cls?: string }[] = [
  { key: "turn", label: "Turn" },
  { key: "request", label: "Req", cls: "hide" },
  { key: "title", label: "Block" },
  { key: "type", label: "Type", cls: "hide" },
  { key: "status", label: "Status" },
  { key: "tokens", label: "Tokens", cls: "r" },
];

/** Blocks of no turn come last. */
const order = (turn: number): number => (turn < 0 ? Infinity : turn);

function valueOf(m: Moment, k: Key): (b: Block) => string | number {
  if (k === "turn") return (b) => order(m.turnOf(b));
  if (k === "request") return (b) => b.request ?? Infinity;
  if (k === "title") return (b) => titleOf(b, m.labelOf(b)).toLowerCase();
  if (k === "type") return m.labelOf;
  if (k === "status") return (b) => b.status ?? "~";
  return (b) => b[k];
}

/** The filter of the table: a cell that is open wins over the focus of the page. */
function filterOf(m: Moment, focus: Focus | undefined, sel: Sel | undefined): { label: string; keep(b: Block): boolean } | undefined {
  if (sel?.k === "cell") return { label: `${turnName(sel.turn)}, ${sel.part}`, keep: (b) => m.turnOf(b) === sel.turn && m.partOf(b) === sel.part };
  if (focus?.k === "part") return { label: focus.part, keep: (b) => m.partOf(b) === focus.part };
  if (focus?.k === "turn") return { label: turnName(focus.turn), keep: (b) => m.turnOf(b) === focus.turn };
  return undefined;
}

function grouped(m: Moment, blocks: Block[], by: GroupBy, limit: number): Item[] {
  if (by === "none") return blocks.slice(0, limit).map((block) => ({ block }));
  const groups = new Map<string | number, Block[]>();
  for (const b of blocks) {
    const k = by === "turn" ? m.turnOf(b) : m.partOf(b);
    const list = groups.get(k);
    if (list) list.push(b);
    else groups.set(k, [b]);
  }
  const all = [...groups].map(([k, list]) => ({ k, list, tokens: list.reduce((s, b) => s + b.tokens, 0) }));
  all.sort((a, b) => (typeof a.k === "number" && typeof b.k === "number" ? order(a.k) - order(b.k) : b.tokens - a.tokens));
  const out: Item[] = [];
  let n = 0;
  for (const { k, list, tokens } of all) {
    if (n >= limit) break;
    const row = typeof k === "number" ? m.rows.find((t) => t.turn === k) : undefined;
    out.push({
      group: typeof k === "string" ? k : `${turnName(k)}${row && k > 0 ? `: ${row.prompt}` : ""}`,
      detail: row && k !== 0 ? `${row.credits === null ? "" : `${fmtCredits(row.credits)} credits · `}${plural(row.requests, "request")}` : "",
      tokens,
    });
    for (const block of list.slice(0, limit - n)) out.push({ block });
    n += list.length;
  }
  return out;
}

function Row({ m, b, max, on }: { m: Moment; b: Block; max: number; on: boolean }): JSX.Element {
  const go = (): void => open({ k: "block", id: b.id });
  const turn = m.turnOf(b);
  const title = titleOf(b, m.labelOf(b));
  return (
    <tr className={on ? "on" : undefined} data-block={b.id} data-testid="table-row" onClick={go}>
      <td>{turn > 0 ? turn : turn === 0 ? "start" : "–"}</td>
      <td className="hide">{b.request ?? "–"}</td>
      <td><div className="nm"><Prov p={b.provenance.tokens} /><button type="button" className="name" data-tip={title} onClick={(e) => { e.stopPropagation(); go(); }}>{title}</button></div></td>
      <td className="hide clip"><Sw part={m.partOf(b)} />{m.labelOf(b)}</td>
      <td><Status status={b.status} /></td>
      <td className="r"><span className="mini" aria-hidden="true"><i style={{ width: `${(b.tokens / max) * 100}%`, background: partColor(m.partOf(b)) }} /></span><Tok v={b.tokens} p={b.provenance.tokens} /></td>
      <td className="r hide">{shareOf(b.tokens, m.step.used)}</td>
      <td className="r hide">{fmtChars(b.chars)}</td>
    </tr>
  );
}

function Rows({ m, items, max, virtual }: { m: Moment; items: Item[]; max: number; virtual: boolean }): JSX.Element {
  const ref = useRef<HTMLTableSectionElement>(null);
  const [top, setTop] = useState(0);
  const sel = useStore((s) => (s.sel?.k === "block" ? s.sel.id : undefined));
  useLayoutEffect(() => {
    const at = ref.current ? Math.round(ref.current.getBoundingClientRect().top + window.scrollY) : 0;
    setTop((t) => (t === at ? t : at));
  });
  const v = useWindowVirtualizer({ count: items.length, estimateSize: () => ROW_PX, overscan: 12, scrollMargin: top, enabled: virtual });
  const shown = v.getVirtualItems();
  const range = virtual ? shown.map((i) => i.index) : items.map((_, i) => i);
  const before = virtual ? (range[0] ?? 0) * ROW_PX : 0;
  const after = virtual ? (items.length - 1 - (range.at(-1) ?? -1)) * ROW_PX : 0;
  return (
    <tbody ref={ref}>
      {before > 0 && <tr className="pad" aria-hidden="true"><td colSpan={8} style={{ height: `${before}px` }} /></tr>}
      {range.map((i) => {
        const it = items[i];
        if (!it) return null;
        if ("block" in it) return <Row key={it.block.id} m={m} b={it.block} max={max} on={it.block.id === sel} />;
        return (
          <tr key={`g${it.group}`} className="gh" data-testid="table-group">
            <td colSpan={3}><div className="clip">{it.group}{it.detail && <span className="hint"> · {it.detail}</span>}</div></td>
            {/* Type and status. A narrow table has two columns less, so both go there. */}
            <td className="hide" /><td className="hide" />
            <td className="r">{fmtTokens(it.tokens)}</td>
            <td className="r hide">{shareOf(it.tokens, m.step.used)}</td>
            <td className="hide" />
          </tr>
        );
      })}
      {after > 0 && <tr className="pad" aria-hidden="true"><td colSpan={8} style={{ height: `${after}px` }} /></tr>}
    </tbody>
  );
}

const GROUPS = [{ id: "none", label: "None" }, { id: "turn", label: "Turn" }, { id: "part", label: "Part" }] as const;

export function BlocksTable(): JSX.Element {
  const m = useMoment();
  const focus = useStore((s) => s.focus);
  const sel = useStore((s) => s.sel);
  const [sort, setSort] = useState<{ key: Key; desc: boolean }>({ key: "tokens", desc: true });
  const [by, setBy] = useState<GroupBy>("none");
  const [all, setAll] = useState(false);

  // Sort once per state of the session. A filter then only picks from the sorted list.
  const sorted = useMemo(() => {
    const val = valueOf(m, sort.key);
    const dir = sort.desc ? -1 : 1;
    return m.now.map((b) => ({ b, v: val(b) })).sort((x, y) => (x.v > y.v ? dir : x.v < y.v ? -dir : y.b.tokens - x.b.tokens)).map((x) => x.b);
  }, [m, sort]);
  const cell = sel?.k === "cell" ? sel : undefined;
  const filter = useMemo(() => filterOf(m, focus, cell), [m, focus, cell]);
  const blocks = useMemo(() => (filter ? sorted.filter(filter.keep) : sorted), [sorted, filter]);
  const items = useMemo(() => grouped(m, blocks, by, all ? Infinity : TOP), [m, blocks, by, all]);
  const max = blocks.reduce((a, b) => Math.max(a, b.tokens), 1);

  const head = (c: { key: Key; label: string; cls?: string }): JSX.Element => {
    const on = sort.key === c.key;
    return (
      <th key={c.key} className={c.cls} aria-sort={on ? (sort.desc ? "descending" : "ascending") : undefined}>
        <button type="button" onClick={() => setSort({ key: c.key, desc: on ? !sort.desc : c.key === "tokens" || c.key === "chars" })}>{c.label}{on && (sort.desc ? " ↓" : " ↑")}</button>
      </th>
    );
  };
  return (
    <section className="card" aria-labelledby="h-blocks" data-testid="blocks">
      <div className="hd">
        <h2 id="h-blocks">Blocks</h2>
        <span className="hint" data-testid="block-count">{`${blocks.length.toLocaleString("en-US")} of ${m.now.length.toLocaleString("en-US")} · ${fmtTokens(blocks.reduce((s, b) => s + b.tokens, 0))} tokens`}</span>
      </div>
      <div className="tctl">
        <span aria-hidden="true">Group</span>
        <Seg label="Group the blocks by" value={by} options={GROUPS} onChange={setBy} />
        {filter && <button type="button" className="chip" onClick={clearFilter} data-testid="filter-chip" aria-label={`Clear the filter ${filter.label}`}>{filter.label} <span aria-hidden="true">×</span></button>}
      </div>
      <table className="bt" data-testid="blocks-table">
        <colgroup>
          <col className="w-turn" /><col className="w-req hide" /><col /><col className="w-type hide" /><col className="w-status" /><col className="w-tokens" /><col className="w-share hide" /><col className="w-chars hide" />
        </colgroup>
        <thead>
          <tr>
            {COLS.map(head)}
            <th className="r hide" data-tip="Share of the tokens in the window">% of used</th>
            {head({ key: "chars", label: "Chars", cls: "r hide" })}
          </tr>
        </thead>
        <Rows m={m} items={items} max={max} virtual={all} />
      </table>
      {blocks.length === 0 && <p className="hint">No blocks here.</p>}
      {blocks.length > TOP && <button type="button" className="btn more" onClick={() => setAll(!all)} data-testid="show-all">{all ? `Show top ${TOP}` : `Show all ${blocks.length.toLocaleString("en-US")} blocks`}</button>}
    </section>
  );
}
