// "Where the window goes": the used window as three columns, part, block and what is inside the block.
import { useState, type JSX, type ReactNode } from "react";
import { ASPECTS, type Aspect, type Block } from "../../core/types.js";
import type { Child } from "../../core/ledger/moment.js";
import { fmtFull, fmtTokens, plural } from "../lib/format.js";
import { bySize, openBlock, useMoment } from "../lib/moment.js";
import { toggle } from "../lib/nav.js";
import { partColor, partFill } from "../lib/parts.js";
import { useStore } from "../lib/store.js";
import { shareOf, titleOf } from "./common.js";
import { topShares } from "./Figures.js";

/** A block thinner than this folds into "smaller blocks". */
const FOLD_PX = 8;
const TWO_LINES = 33;
const ONE_LINE = 18;

function Node({ h, kind = "", part, share = 1, on, name, value, tip, onClick }: { h: number; kind?: string; part?: Aspect; share?: number; on?: boolean; name: string; value: string; tip: string; onClick: () => void }): JSX.Element {
  const text: ReactNode = h >= TWO_LINES ? <><b>{name}</b><span>{value}</span></> : h >= ONE_LINE ? <b>{name} <span>{value}</span></b> : null;
  return (
    <button type="button" className={`nd ${kind}${on ? " on" : ""}${text ? "" : " thin"}`} style={{ height: `${Math.max(1, h - 2)}px`, ...(part ? partFill(part, share) : {}) }} data-tip={tip} aria-label={text ? undefined : tip} onClick={onClick}>
      {text}
    </button>
  );
}

const callsOf = (c: Child): string => (c.calls ? `, ${plural(c.calls, "call")}` : "");

function Inside({ b, h, part, share }: { b: Block; h: number; part: Aspect; share: number }): JSX.Element {
  const m = useMoment();
  const all = m.children.get(b.id);
  if (!all?.length) return <div style={{ height: `${h}px` }} />;
  const sum = all.reduce((s, c) => s + c.tokens, 0) || 1;
  const px = (t: number): number => (h * t) / sum;
  const used = all.filter((c) => !c.unused).sort((x, y) => y.tokens - x.tokens);
  const unused = all.filter((c) => c.unused);
  const usedTokens = used.reduce((s, c) => s + c.tokens, 0);
  const unusedTokens = unused.reduce((s, c) => s + c.tokens, 0);
  const count = unused.reduce((s, c) => s + c.count, 0);
  const go = (): void => openBlock(m, b);
  const what = typeof b.meta.skill === "string" ? "sections" : "used";
  return (
    <div className="inside" style={{ height: `${h}px` }}>
      {used.every((c) => px(c.tokens) >= ONE_LINE)
        ? used.map((c) => <Node key={c.name} h={px(c.tokens)} part={part} share={0.72 * share} name={c.name} value={`${fmtTokens(c.tokens)}${callsOf(c)}`} tip={`${c.name}${callsOf(c)}: ${fmtFull(c.tokens)} tokens`} onClick={go} />)
        : <Node h={px(usedTokens)} part={part} share={0.72 * share} name={used.length === 1 ? used[0]!.name : `${used.length} ${what}`} value={fmtTokens(usedTokens)} tip={`${used.length} ${what}: ${used.slice(0, 12).map((c) => c.name + callsOf(c)).join(", ")}${used.length > 12 ? "…" : ""}`} onClick={go} />}
      {unused.length > 0 && <Node h={px(unusedTokens)} kind="pale" name={unused.length === 1 && count === 1 ? unused[0]!.name : `${count} never used`} value={`${fmtTokens(unusedTokens)} · ${shareOf(unusedTokens, m.step.used)}`} tip={`Never used: ${unused.slice(0, 12).map((c) => c.name).join(", ")}${unused.length > 12 ? "…" : ""}`} onClick={go} />}
    </div>
  );
}

function Icicle(): JSX.Element {
  const m = useMoment();
  const focus = useStore((s) => s.focus);
  const sel = useStore((s) => (s.sel?.k === "block" ? s.sel.id : undefined));
  const used = Math.max(1, m.step.used);
  const H = Math.round(Math.max(400, Math.min(600, window.innerWidth * 0.38)));
  const groups = ASPECTS.map((part) => {
    const blocks = [...m.cells.values()].flatMap((r) => r.get(part)?.blocks ?? []).filter((b) => b.tokens > 0).sort(bySize);
    const big = blocks.filter((b) => (b.tokens / used) * H >= FOLD_PX);
    return { part, tokens: m.parts.get(part) ?? 0, big, small: blocks.slice(big.length), share: focus?.k === "part" && focus.part !== part ? 0.25 : 1 };
  }).filter((g) => g.tokens > 0).sort((a, b) => b.tokens - a.tokens);
  const px = (t: number): number => (t / used) * H;
  return (
    <div className="ice" data-testid="icicle">
      <div>
        <div className="ch">Harness part</div>
        {groups.map((g) => <Node key={g.part} h={px(g.tokens)} part={g.part} share={g.share} on={focus?.k === "part" && focus.part === g.part} name={g.part} value={`${fmtTokens(g.tokens)} · ${shareOf(g.tokens, used)}`} tip={`${g.part}: ${fmtFull(g.tokens)} tokens`} onClick={() => toggle({ k: "part", part: g.part })} />)}
      </div>
      <div>
        <div className="ch">Block</div>
        {groups.map((g) => {
          const rest = g.small.reduce((s, b) => s + b.tokens, 0);
          return [
            ...g.big.map((b) => <Node key={b.id} h={px(b.tokens)} part={g.part} share={g.share} on={sel === b.id} name={titleOf(b, m.labelOf(b))} value={`${fmtTokens(b.tokens)} · ${shareOf(b.tokens, used)}`} tip={`${titleOf(b, m.labelOf(b))}: ${fmtFull(b.tokens)} tokens`} onClick={() => openBlock(m, b)} />),
            rest > 0 && <Node key={g.part} h={px(rest)} kind="fold" name={plural(g.small.length, "smaller block")} value={fmtTokens(rest)} tip={`${plural(g.small.length, "smaller block")} of ${g.part}: ${fmtFull(rest)} tokens`} onClick={() => toggle({ k: "part", part: g.part })} />,
          ];
        })}
      </div>
      <div className="c3">
        <div className="ch">Inside the block</div>
        {groups.map((g) => [
          ...g.big.map((b) => <Inside key={b.id} b={b} h={px(b.tokens)} part={g.part} share={g.share} />),
          <div key={g.part} style={{ height: `${px(g.small.reduce((s, b) => s + b.tokens, 0))}px` }} />,
        ])}
      </div>
    </div>
  );
}

export function Breakdown(): JSX.Element {
  const m = useMoment();
  const [open, setOpen] = useState(false);
  const parts = [...m.parts].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  return (
    <details className="card" data-testid="breakdown" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span className="chev" aria-hidden="true" />
        <h2>Where the window goes</h2>
        <span className="sum">
          <span className="strip">{parts.map(([p, v]) => <i key={p} style={{ width: `${(v / Math.max(1, m.step.used)) * 100}%`, background: partColor(p) }} data-tip={`${p}: ${fmtTokens(v)}, ${shareOf(v, m.step.used)}`} />)}</span>
          <span className="hint">{topShares(m.parts, m.step.used, 2)}</span>
        </span>
      </summary>
      {open && (
        <>
          <Icicle />
          <div className="iceleg">
            <span>Height is tokens of the used window</span>
            <span><span className="sw key-pale" />Loaded but never used</span>
            <span><span className="sw key-fold" />Small items folded together</span>
          </div>
        </>
      )}
    </details>
  );
}
