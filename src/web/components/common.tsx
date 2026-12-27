// Shared building blocks: the part mark, status glyphs, numbers with their provenance, and rows.
import { useEffect, useRef, useState, type JSX, type ReactNode, type RefObject } from "react";
import type { Aspect, Block, Provenance } from "../../core/types.js";
import { mid } from "../lib/chart.js";
import { fmtShare, fmtTokens, PROVENANCE, STATUS_LABEL } from "../lib/format.js";
import { openBlock, useMoment, type EventKind } from "../lib/moment.js";
import { partColor } from "../lib/parts.js";

/** The width of an element, kept up to date. `initial` is the width before the first measurement. */
export function useWidth(initial: number): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = (cw: number): void => {
      if (cw > 50) setW(Math.floor(cw));
    };
    set(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((es) => set(es[0]?.contentRect.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** The color of a part. A label always stands next to it. */
export function Sw({ part }: { part: Aspect }): JSX.Element {
  return <span className="sw" style={{ background: partColor(part) }} aria-hidden="true" />;
}

const line = { fill: "none", stroke: "currentColor" } as const;

/** The mark of an event. Shape tells them apart, not only color. */
export const GLYPH: Record<EventKind, JSX.Element> = {
  skill: <path d="M0,-5L5,0L0,5L-5,0Z" strokeWidth={1.4} {...line} />,
  tools: <rect x={-4.2} y={-4.2} width={8.4} height={8.4} rx={1} strokeWidth={1.4} {...line} />,
  sub: <><circle r={4.8} strokeWidth={1.4} {...line} /><circle r={1.8} fill="currentColor" /></>,
  file: <path d="M-3.6,-5H1.5L3.8,-2.7V5H-3.6Z" strokeWidth={1.4} {...line} />,
  compact: <path d="M-4.5,-5L0,-1.2L4.5,-5M-4.5,5L0,1.2L4.5,5" strokeWidth={1.6} {...line} />,
  failed: <path d="M-4.5,-4.5L4.5,4.5M4.5,-4.5L-4.5,4.5" strokeWidth={2.2} strokeLinecap="round" {...line} />,
  denied: <><circle r={5} strokeWidth={1.8} {...line} /><path d="M-3.5,3.5L3.5,-3.5" strokeWidth={1.8} {...line} /></>,
};

export const EVENT_LABEL: Record<EventKind, string> = {
  skill: "Skill loaded",
  tools: "Tools loaded",
  sub: "Sub-agent",
  file: "File attached",
  compact: "Window compacted",
  failed: "Failed call",
  denied: "Denied call",
};

export function Gly({ k, title }: { k: EventKind; title?: string }): JSX.Element {
  return (
    <svg className="gly" viewBox="-6 -6 12 12" width={12} height={12} data-kind={k} aria-hidden={title ? undefined : true} role={title ? "img" : undefined} aria-label={title}>
      {GLYPH[k]}
    </svg>
  );
}

export function Status({ status }: { status: string | undefined }): JSX.Element | null {
  if (!status) return null;
  const mark = status === "failed" || status === "denied" ? <Gly k={status} /> : status === "ok" ? "✓ " : null;
  return <span className="st" data-status={status}>{mark}{STATUS_LABEL[status] ?? status}</span>;
}

/** A token or character count. An estimate starts with "~". */
export function Tok({ v, p, sign = "" }: { v: number; p: Provenance; sign?: string }): JSX.Element {
  return (
    <span className="tok" data-provenance={p} data-tip={PROVENANCE[p].help}>
      {p === "estimated" && "~"}{sign}{fmtTokens(v)}
    </span>
  );
}

/** The size of a block in the window. A block that left it has no size there. */
export function Size({ b }: { b: Block }): JSX.Element {
  return b.inWindow ? <Tok v={b.tokens} p={b.provenance.tokens} /> : <span data-tip="This block is no longer in the window">–</span>;
}

/** How a number was obtained, as a mark: reported, derived or estimated. */
export function Prov({ p }: { p: Provenance }): JSX.Element {
  return <span className="pv" role="img" aria-label={p} data-tip={PROVENANCE[p].help}>{PROVENANCE[p].mark}</span>;
}

export function Info({ tip, label }: { tip: string; label: string }): JSX.Element {
  return <button type="button" className="info" data-tip={tip} aria-label={label}>i</button>;
}

export function Seg<T extends string>({ label, value, options, onChange, testId }: { label: string; value: T; options: readonly { id: T; label: string; tip?: string }[]; onChange: (v: T) => void; testId?: string }): JSX.Element {
  return (
    <div className="seg" role="group" aria-label={label} data-testid={testId}>
      {options.map((o) => <button key={o.id} type="button" aria-pressed={o.id === value} data-tip={o.tip} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  );
}

export function Bar({ share, color }: { share: number; color: string }): JSX.Element {
  return <span className="bar" aria-hidden="true"><i style={{ width: `${Math.min(100, share * 100)}%`, background: color }} /></span>;
}

export const shareOf = (tokens: number, used: number): string => fmtShare(used > 0 ? (tokens / used) * 100 : 0);

/** The name of a block in a list. */
export function titleOf(b: Block, label: string): string {
  const title = b.title || label;
  return b.call?.target && !title.includes(b.call.target) ? `${title}: ${b.call.target}` : title;
}

/** A short name for a chart label: a call and its result go by the tool and its argument. */
export const shortName = (b: Block, label: string, n: number): string => mid(b.call && b.type === "tool.result" ? `${b.call.tool} ${b.call.target}`.trim() : titleOf(b, label), n);

/** One block of a list in the inspector, with a bar against the largest of the list. */
export function BlockRow({ b, max }: { b: Block; max?: number }): JSX.Element {
  const m = useMoment();
  const part = m.partOf(b);
  return (
    <button type="button" className="li" data-block={b.id} data-testid="block-row" onClick={() => openBlock(m, b)}>
      <span className="n">
        <Sw part={part} />
        {titleOf(b, m.labelOf(b))}
        {(b.status === "failed" || b.status === "denied") && <> <Gly k={b.status} title={b.status} /></>}
        {!b.inWindow && <span className="tag">evicted</span>}
      </span>
      <span className="v"><Size b={b} /></span>
      {max !== undefined && <Bar share={b.tokens / Math.max(1, max)} color={partColor(part)} />}
    </button>
  );
}

const LIST_MAX = 100;

export function BlockRows({ blocks }: { blocks: Block[] }): JSX.Element {
  const list = blocks.slice().sort((a, b) => b.tokens - a.tokens);
  return (
    <>
      {list.slice(0, LIST_MAX).map((b) => <BlockRow key={b.id} b={b} max={list[0]!.tokens} />)}
      {list.length > LIST_MAX && <p className="hint">{`The largest ${LIST_MAX} of ${list.length.toLocaleString("en-US")}. The blocks table on the page has them all.`}</p>}
    </>
  );
}

/** Large figures in a row. */
export function Nums({ items }: { items: [label: string, value: ReactNode][] }): JSX.Element {
  return <div className="nums">{items.map(([l, v]) => <div key={l}>{l}<b>{v}</b></div>)}</div>;
}
