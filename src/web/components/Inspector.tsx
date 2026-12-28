// The inspector: the end point of every drill-down. It slides in over the page from the right, below
// the header, and never changes the layout. On a phone it takes the whole screen.
import { useEffect, useRef, type JSX, type ReactNode } from "react";
import { ASPECTS, type Block } from "../../core/types.js";
import { closeSub, openSub } from "../lib/api.js";
import { mid } from "../lib/chart.js";
import { fmtCredits, fmtTokens, plural } from "../lib/format.js";
import { bySize, openBlock, openRequest, openTurn, turnName, useMoment, type Moment } from "../lib/moment.js";
import { back, close, open } from "../lib/nav.js";
import { PART_TIP, partColor } from "../lib/parts.js";
import { getState, useStore, type Sel } from "../lib/store.js";
import { Bar, BlockRow, BlockRows, Gly, Nums, Prov, shareOf, Status, Sw, titleOf } from "./common.js";
import { BlockView } from "./InspectorBlock.js";
import { ModelIcon } from "./ModelIcon.js";
import { Requests } from "./Requests.js";
import { SubAgentView } from "./SubAgentView.js";
import { ToolsLine } from "./Turns.js";

interface View {
  crumbs: ReactNode[];
  title: string;
  tags?: ReactNode;
  step?: JSX.Element;
  body: JSX.Element;
}

const sum = (blocks: Block[]): number => blocks.reduce((s, b) => s + b.tokens, 0);

const turnLink = (t: number): JSX.Element => <button type="button" className="lnk" onClick={() => openTurn(t)}>{turnName(t)}</button>;

function Stepper({ at, count, label, go }: { at: number; count: number; label: (i: number) => string; go: (i: number) => void }): JSX.Element {
  return (
    <div className="step" data-testid="stepper">
      <button type="button" className="sbt" disabled={at <= 0} onClick={() => go(at - 1)} aria-label="Previous" data-tip={at > 0 ? label(at - 1) : undefined}>‹</button>
      <span><b>{label(at)}</b> <span className="est">{at + 1} of {count}</span></span>
      <button type="button" className="sbt" disabled={at >= count - 1} onClick={() => go(at + 1)} aria-label="Next" data-tip={at < count - 1 ? label(at + 1) : undefined}>›</button>
    </div>
  );
}

function blockView(m: Moment, b: Block, run?: string): View {
  const label = m.labelOf(b);
  const crumbs: ReactNode[] = run
    ? [<button type="button" className="lnk" onClick={() => open({ k: "sub", id: run })}>Sub-agent run</button>, label]
    : [turnLink(m.turnOf(b)), ...(b.request === undefined ? [] : [<button type="button" className="lnk" onClick={() => openRequest(m, b.request!)}>{b.request ? `Request ${b.request}` : "Before request 1"}</button>]), label];
  return {
    crumbs,
    title: titleOf(b, label),
    tags: <><span><Sw part={m.partOf(b)} />{label}, {m.partOf(b)}</span><span><Prov p={b.provenance.tokens} /> {b.provenance.tokens}</span><Status status={b.status} /></>,
    body: <BlockView key={b.id} b={b} main={!run} />,
  };
}

function requestView(m: Moment, r: number): View | undefined {
  const s = m.steps[r];
  if (!s) return undefined;
  const added = m.data.blocks.filter((b) => b.scope === "main" && (r ? b.request === r : m.turnOf(b) === 0)).map((b) => m.block(b.id) ?? b);
  return {
    crumbs: [turnLink(s.turn), r ? `Request ${r}` : "Before request 1"],
    title: r ? m.data.turns.find((t) => t.index === s.turn)?.prompt || `Request ${r}` : "Startup, before the first prompt",
    step: <Stepper at={r} count={m.steps.length} label={(i) => (i ? `Request ${i}` : "Startup")} go={(i) => openRequest(m, i)} />,
    body: (
      <>
        <Nums items={[["Added", `+${fmtTokens(s.added)}`], ["Used after", fmtTokens(s.used)], ["Of window", `${s.pct.toFixed(2)}%`]]} />
        {added.length ? <><h3>What it added</h3><BlockRows blocks={added} /></> : <p className="hint">No new blocks in this request.</p>}
      </>
    ),
  };
}

function turnView(m: Moment, turn: number): View {
  const at = m.rows.findIndex((t) => t.turn === turn);
  const t = m.rows[at];
  const cells = m.cells.get(turn);
  const parts = ASPECTS.flatMap((p) => (cells?.get(p)?.tokens ? [{ p, v: cells.get(p)!.tokens }] : [])).sort((a, b) => b.v - a.v);
  const holds = parts.reduce((s, x) => s + x.v, 0);
  const s = t?.summary;
  return {
    crumbs: [turnName(turn)],
    title: turn > 0 ? t?.prompt || turnName(turn) : turn === 0 ? "Startup, before the first prompt" : "Tokens that belong to no turn",
    tags: s && t ? <><span>{plural(t.requests, "request")}</span><span>{fmtCredits(t.credits)} credits</span><ToolsLine n={t.tools} /><span><ModelIcon model={s.model} /> {s.model}</span></> : undefined,
    ...(at >= 0 ? { step: <Stepper at={at} count={m.rows.length} label={(i) => turnName(m.rows[i]!.turn)} go={(i) => openTurn(m.rows[i]!.turn)} /> } : {}),
    body: (
      <>
        <Nums items={[["Added", `${turn > 0 ? "+" : ""}${fmtTokens(t?.added ?? holds)}`], ["Now of used", shareOf(holds, m.step.used)], ["Requests", t?.requests ?? "–"]]} />
        <h3>By part <span>what is still in the window</span></h3>
        {parts.map(({ p, v }) => (
          <button key={p} type="button" className="li" data-part={p} onClick={() => open({ k: "cell", turn, part: p })}>
            <span className="n"><Sw part={p} />{p}</span><span className="v">{fmtTokens(v)}</span><Bar share={v / parts[0]!.v} color={partColor(p)} />
          </button>
        ))}
        <h3>Requests</h3>
        <Requests key={turn} turn={turn} />
      </>
    ),
  };
}

function figureView(m: Moment, id: "unused" | "failed" | "credits"): View {
  if (id === "unused") {
    const tokens = m.unused.reduce((s, u) => s + u.tokens, 0);
    return {
      crumbs: ["Loaded, never used"],
      title: "Loaded, but never used",
      tags: <span>{fmtTokens(tokens)} tokens, {shareOf(tokens, m.step.used)} of used</span>,
      body: (
        <>
          {m.unused.map((u) => (
            <div key={u.block.id} data-testid="unused-group">
              <h3>{titleOf(u.block, m.labelOf(u.block))} <span>{fmtTokens(u.tokens)} never used of {fmtTokens(u.block.tokens)}</span></h3>
              <BlockRow b={u.block} />
              <p className="hint">{u.items.slice(0, 8).map((c) => c.name).join(", ")}{u.items.length > 8 && `, and ${u.items.length - 8} more`}</p>
            </div>
          ))}
          {m.unused.length === 0 && <p className="hint">Everything that the viewer can check was used.</p>}
          {!m.data.window.hasBreakdown && <p className="hint">MCP schemas and the skill index were not checked: this session has no context breakdown, so their sizes are not known.</p>}
          {m.now.some((b) => b.type === "tools.builtin_specs") && <p className="hint">The built-in tool schemas are not in this list: kiro-cli records their total size, not their names.</p>}
        </>
      ),
    };
  }
  if (id === "failed") {
    return {
      crumbs: ["Failed or denied"],
      title: "Failed or denied calls",
      tags: <span>{fmtTokens(m.badTokens)} tokens of calls and results are still in the window</span>,
      body: (
        <>
          {m.bad.slice(0, 100).map((x) => {
            const b = m.block(x.id) ?? x;
            const st = b.status === "denied" ? "denied" : "failed";
            return (
              <div key={b.id} data-testid="bad-call">
                <div className="why"><b className={st === "failed" ? "ico-f" : "ico-d"}><Gly k={st} />{st === "failed" ? "Failed" : "Denied"}</b> {turnLink(m.turnOf(b))}. {b.call?.reason ?? "Kiro CLI recorded no reason."}</div>
                <BlockRow b={b} />
              </div>
            );
          })}
          {m.bad.length > 100 && <p className="hint">{`The first 100 of ${m.bad.length}.`}</p>}
          {m.bad.length === 0 && <p className="hint">Nothing failed.</p>}
        </>
      ),
    };
  }
  const c = m.data.credits;
  const turns = m.rows.filter((t) => t.turn > 0 && t.credits !== null);
  const total = turns.reduce((s, t) => s + (t.credits ?? 0), 0);
  const max = Math.max(...turns.map((t) => t.credits ?? 0), 1e-9);
  return {
    crumbs: ["Credits"],
    title: "Credits by turn",
    tags: c && <span data-testid="credit-split">Main {fmtCredits(c.main)}, delegated {fmtCredits(c.delegated)}, auxiliary {fmtCredits(c.auxiliary)}</span>,
    body: (
      <>
        {turns.map((t) => (
          <button key={t.turn} type="button" className="li" data-testid="credit-row" onClick={() => openTurn(t.turn)}>
            <span className="n">Turn {t.turn}: {t.prompt}</span><span className="v">{fmtCredits(t.credits)}</span><Bar share={(t.credits ?? 0) / max} color="var(--sel)" />
          </button>
        ))}
        <p className="hint">{turns.length ? `The turns add up to ${fmtCredits(total)}. kiro-cli counts delegated and auxiliary work for the session.` : "kiro-cli has not written credits yet."}</p>
      </>
    ),
  };
}

function viewOf(m: Moment, sel: Sel, sub: Block[] | undefined): View | undefined {
  switch (sel.k) {
    case "block": {
      const b = m.block(sel.id);
      return b && blockView(m, b);
    }
    case "req":
      return requestView(m, sel.request);
    case "turn":
      return m.rows.some((t) => t.turn === sel.turn) || m.cells.has(sel.turn) ? turnView(m, sel.turn) : undefined;
    case "cell": {
      const blocks = m.cells.get(sel.turn)?.get(sel.part)?.blocks ?? [];
      return {
        crumbs: [turnLink(sel.turn), sel.part],
        title: `${sel.part} in ${turnName(sel.turn).toLowerCase()}`,
        body: <><Nums items={[["Tokens", fmtTokens(sum(blocks))], ["Of used", shareOf(sum(blocks), m.step.used)], ["Blocks", blocks.length]]} /><BlockRows blocks={blocks} /></>,
      };
    }
    case "part": {
      const blocks = [...m.cells.values()].flatMap((r) => r.get(sel.part)?.blocks ?? []).sort(bySize);
      const unused = m.unused.filter((u) => m.partOf(u.block) === sel.part).reduce((s, u) => s + u.tokens, 0);
      return {
        crumbs: [sel.part],
        title: sel.part,
        tags: <span>{PART_TIP[sel.part]}</span>,
        body: <><Nums items={[["Tokens", fmtTokens(sum(blocks))], ["Of used", shareOf(sum(blocks), m.step.used)], ["Never used", fmtTokens(unused)]]} /><h3>Blocks</h3><BlockRows blocks={blocks} /></>,
      };
    }
    case "figure":
      return figureView(m, sel.id);
    case "sub": {
      if (sel.block !== undefined) {
        const b = sub?.find((x) => x.id === sel.block);
        return b ? blockView(m, b, sel.id) : { crumbs: ["Sub-agent run"], title: "Sub-agent run", body: <p className="hint" role="status">Loading the run…</p> };
      }
      const run = m.data.subLedgers.find((s) => s.subExecutionId === sel.id);
      const from = run?.parentBlockId ? m.block(run.parentBlockId) : undefined;
      return {
        crumbs: [...(from ? [<button type="button" className="lnk" onClick={() => openBlock(m, from)}>{mid(titleOf(from, m.labelOf(from)), 36)}</button>] : []), "Sub-agent run"],
        title: `Sub-agent ${run?.agent ?? "run"}`,
        body: <SubAgentView id={sel.id} />,
      };
    }
  }
}

export function Inspector(): JSX.Element {
  const m = useMoment();
  const sel = useStore((s) => s.sel);
  const canBack = useStore((s) => s.hist.length > 0);
  const sub = useStore((s) => s.sub?.blocks);
  const box = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const run = sel?.k === "sub" ? sel.id : undefined;
  useEffect(() => {
    if (run === undefined) return;
    openSub(run);
    return closeSub;
  }, [run]);

  const view = sel && (viewOf(m, sel, sub) ?? { crumbs: ["Not found"], title: "Not in this session", body: <p className="hint">{m.latest ? "The session has no such item." : "The session had no such item at this request. Reset the filters to see the latest state."}</p> });
  const isOpen = view !== undefined;
  const target = JSON.stringify(sel);

  // Focus moves to the inspector when it opens, and back to where it came from when it closes. The
  // chart keeps the focus, so that the arrow keys go on.
  useEffect(() => {
    if (!isOpen) return;
    const from = document.activeElement;
    if (!from?.classList.contains("plot")) box.current?.querySelector<HTMLElement>("[data-close]")?.focus({ preventScroll: true });
    return () => {
      if (from instanceof Element && from.isConnected && "focus" in from) (from as HTMLElement).focus({ preventScroll: true });
    };
  }, [isOpen]);
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    // The control that was pressed can be gone in the new view.
    if (isOpen && document.activeElement === document.body) box.current?.querySelector<HTMLElement>("[data-close]")?.focus({ preventScroll: true });
  }, [isOpen, target]);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === "Escape" && getState().sel && !getState().pickerOpen) close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <div className={isOpen ? "side-scrim on" : "side-scrim"} onClick={close} />
      <aside className={isOpen ? "side open" : "side"} ref={box} aria-label="Inspector" inert={!isOpen} data-testid="inspector" data-open={isOpen}>
        {view && (
          <>
            <div className="sh">
              <div className="nav">
                <nav className="crumb" aria-label="Breadcrumb" data-testid="breadcrumb">
                  <button type="button" className="lnk" onClick={close}>Session</button>
                  {view.crumbs.map((c, i) => <span key={i}><span aria-hidden="true">› </span>{c}</span>)}
                </nav>
                <span className="sp" />
                {canBack && <button type="button" className="ib" onClick={back} data-tip="Back to the previous view" aria-label="Back" data-testid="insp-back">←</button>}
                <button type="button" className="ib" onClick={close} data-tip="Close (Esc)" aria-label="Close inspector" data-close data-testid="insp-close">×</button>
              </div>
              {view.step}
              <h2 data-testid="insp-title">{view.title}</h2>
              {view.tags && <div className="tags">{view.tags}</div>}
            </div>
            <div className="sb" ref={bodyRef} tabIndex={0} role="region" aria-label="Details">{view.body}</div>
            <div className="sf">
              {canBack && <button type="button" className="btn" onClick={back}>← Back</button>}
              <span className="sp" />
              <button type="button" className="btn" onClick={close}>Close</button>
            </div>
          </>
        )}
      </aside>
    </>
  );
}
