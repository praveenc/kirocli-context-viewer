// How the window grew: a line of the share used after each request, and bars for what each one added.
// A replay shows the whole page as of an earlier request.
import { memo, useEffect, useState, type JSX, type KeyboardEvent, type MouseEvent } from "react";
import { ASPECTS, type Aspect } from "../../core/types.js";
import { axisTop, binSize, mid, niceTop, replayPace } from "../lib/chart.js";
import { fmtFull, fmtTokens } from "../lib/format.js";
import { openBlock, openRequest, turnName, useMoment, type Event, type EventKind, type Moment } from "../lib/moment.js";
import { toggle } from "../lib/nav.js";
import { PART_TIP, partColor } from "../lib/parts.js";
import { getState, setState, useStore, type Focus } from "../lib/store.js";
import { EVENT_LABEL, Gly, GLYPH, Info, shortName, Sw, titleOf, useWidth } from "./common.js";

const TOP = 14;

interface Geo {
  left: number;
  right: number;
  /** Requests in one column. More than 1 when a column would be too thin. */
  bin: number;
  cols: number;
  cw: number;
  lineEnd: number;
  barTop: number;
  barEnd: number;
  height: number;
}

function geoOf(w: number, n: number): Geo {
  const small = w < 560;
  const left = small ? 46 : 50;
  const right = small ? 8 : 14;
  const bin = binSize(n, w - left - right, 4);
  const cols = Math.ceil(n / bin);
  const lineEnd = TOP + Math.round(Math.max(150, Math.min(220, w * 0.22)));
  const barTop = lineEnd + 22;
  const barEnd = barTop + Math.round(Math.max(70, Math.min(110, w * 0.12)));
  return { left, right, bin, cols, cw: (w - left - right) / cols, lineEnd, barTop, barEnd, height: barEnd + 64 };
}

/** The request that a column stands for: the one that added the most. */
function requestOf(m: Moment, g: Geo, col: number): number {
  let best = col * g.bin;
  for (let i = best + 1; i < Math.min(m.steps.length, (col + 1) * g.bin); i++) if (best === 0 || m.steps[i]!.added > m.steps[best]!.added) best = i;
  return g.bin === 1 ? col : best;
}

function partsOf(m: Moment, byType: Record<string, number>, into = new Map<Aspect, number>()): Map<Aspect, number> {
  for (const [t, v] of Object.entries(byType)) {
    const p = m.partOfType(t);
    into.set(p, (into.get(p) ?? 0) + v);
  }
  return into;
}

const RANK: Record<EventKind, number> = { failed: 0, denied: 1, compact: 2, skill: 3, tools: 4, sub: 5, file: 6 };

interface Mark {
  x: number;
  request: number;
  events: Event[];
}

/** One mark per event, and one mark for several events where they would overlap. */
function marksOf(m: Moment, g: Geo): Mark[] {
  const out: Mark[] = [];
  for (const [request, list] of [...m.events].sort((a, b) => a[0] - b[0])) {
    const center = g.left + (request / g.bin + 0.5 / g.bin) * g.cw;
    const spread = list.length * 13 <= Math.max(g.cw, 13);
    const items = spread ? list.map((e, i) => ({ x: center + (i - (list.length - 1) / 2) * 13, request, events: [e] })) : [{ x: center, request, events: list }];
    for (const it of items) {
      const last = out.at(-1);
      if (last && it.x - last.x < 12.5) last.events = [...last.events, ...it.events];
      else out.push(it);
    }
  }
  for (const k of out) k.events = k.events.slice().sort((a, b) => RANK[a.kind] - RANK[b.kind]);
  return out;
}

const label = (m: Moment, r: number): string => {
  const b = m.top.get(r);
  return b ? shortName(b, m.labelOf(b), 26) : "";
};

const Plot = memo(function Plot({ m, w, g, focus, selected }: { m: Moment; w: number; g: Geo; focus: Focus | undefined; selected: number | undefined }): JSX.Element {
  const { steps, r } = m;
  const { left, right, bin, cols, cw, lineEnd, barTop, barEnd } = g;
  const end = w - right;
  const x = (i: number): number => left + (i / bin) * cw;
  const yTop = axisTop(Math.max(...steps.map((s) => s.pct)));
  const y = (p: number): number => lineEnd - (Math.min(p, yTop) / yTop) * (lineEnd - TOP);
  const cells = Array.from({ length: cols }, (_, c) => {
    const parts = new Map<Aspect, number>();
    const at = Math.max(1, c * bin);
    const own = steps.slice(at, (c + 1) * bin);
    for (const s of own) partsOf(m, s.addedBy, parts);
    return { parts, turns: new Set(own.map((s) => s.turn)), after: at > r, sum: [...parts.values()].reduce((a, v) => a + v, 0) };
  });
  const top = niceTop(Math.max(...cells.map((c) => c.sum)));
  const yb = (v: number): number => barEnd - (v / top) * (barEnd - barTop);

  const spans: { turn: number; a: number; b: number }[] = [];
  steps.forEach((s, i) => {
    const turn = i === 0 ? 0 : s.turn;
    const last = spans.at(-1);
    if (last?.turn === turn) last.b = i + 1;
    else spans.push({ turn, a: i, b: i + 1 });
  });

  const path = (a: number, b: number): string => {
    let d = `M${x(a)},${y(steps[a]!.pct)}`;
    for (let i = a; i <= b; i++) d += `V${y(steps[i]!.pct)}H${x(i + 1)}`;
    return d;
  };
  const past = path(0, r);

  const placed: { x1: number; x2: number; y: number }[] = [];
  const place = (text: string, at: number, base: number): { x: number; y: number } => {
    const tw = text.length * 7;
    const tx = at - tw - 6 >= left ? at - tw - 6 : Math.min(at + 7, end - tw);
    let ty = Math.max(11, base - 7);
    for (const p of placed) if (Math.abs(p.y - ty) < 14 && tx < p.x2 && tx + tw > p.x1) ty = p.y - 14 < 11 ? p.y + 14 : p.y - 14;
    placed.push({ x1: tx, x2: tx + tw, y: ty });
    return { x: tx, y: ty };
  };
  const latest = `${steps[r]!.pct.toFixed(2)}%`;
  const latestX = Math.max(x(r + 1), left + latest.length * 7);
  placed.push({ x1: latestX - latest.length * 7, x2: latestX, y: Math.max(11, y(steps[r]!.pct) - 8) });
  const jumps = steps.map((s, i) => ({ i, v: s.added })).slice(1, r + 1).filter((j) => j.v > 0).sort((a, b) => b.v - a.v).slice(0, w < 560 ? 1 : 3)
    .map((j) => {
      const text = `+${fmtTokens(j.v)} ${label(m, j.i)}`;
      const cx = x(j.i) + cw / bin / 2;
      const cy = y(steps[j.i]!.pct);
      return { ...j, text, cx, cy, at: place(text, cx, cy) };
    });

  const digits = String(steps.length - 1).length * 7 + 10;
  const every = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((k) => (k / bin) * cw >= digits) ?? steps.length;
  const events = barEnd + 18;
  const reqs = events + 20;
  const turns = reqs + 18;
  let labelEnd = 0;

  return (
    <>
      {spans.map((s, i) => {
        const on = focus?.k === "turn" && focus.turn === s.turn;
        return (i % 2 === 1 || on) && <rect key={i} x={x(s.a)} y={TOP} width={x(s.b) - x(s.a)} height={barEnd - TOP} style={{ fill: on ? "var(--sel)" : "var(--band)", opacity: on ? 0.09 : 1 }} />;
      })}
      {[0, yTop / 2, yTop].map((p) => <g key={p}><line className="gl" x1={left} x2={end} y1={y(p)} y2={y(p)} /><text x={left - 7} y={y(p) + 4} textAnchor="end">{p}%</text></g>)}
      {[0, top / 2, top].map((v) => <g key={v}><line className="gl" x1={left} x2={end} y1={yb(v)} y2={yb(v)} /><text x={left - 7} y={yb(v) + 4} textAnchor="end">{v ? `+${fmtTokens(v).replace(".0k", "k")}` : "0"}</text></g>)}
      <text x={left} y={barTop - 6}>Added in each request</text>
      <path d={`${past}V${lineEnd}H${left}Z`} style={{ fill: "var(--area)" }} />
      <path d={past} style={{ fill: "none", stroke: "var(--sel)", strokeWidth: 2 }} data-testid="chart-line" />
      {r < steps.length - 1 && <path d={`M${x(r + 1)},${y(steps[r]!.pct)}${path(r + 1, steps.length - 1).replace("M", "L")}`} style={{ fill: "none", stroke: "var(--ink3)", strokeWidth: 1.5, strokeDasharray: "3 3" }} data-testid="chart-later" />}
      <text x={left + 5} y={Math.min(y(steps[0]!.pct) + 15, lineEnd - 4)} className="lab">Startup {fmtTokens(steps[0]!.used)}</text>
      {jumps.map((j) => <g key={j.i}><circle cx={j.cx} cy={j.cy} r={3.2} style={{ fill: "var(--sel)" }} /><text x={j.at.x} y={j.at.y} className="lab" data-testid="jump-label">{j.text}</text></g>)}
      <text x={latestX} y={Math.max(11, y(steps[r]!.pct) - 8)} textAnchor="end" className="lab">{latest}</text>
      {cells.map((c, i) => {
        let sum = 0;
        const bw = Math.max(cw * 0.58, Math.min(3, cw - 1));
        const off = c.after || (focus?.k === "turn" && !c.turns.has(focus.turn));
        return ASPECTS.map((p) => {
          const v = c.parts.get(p);
          if (!v) return null;
          const y1 = yb(sum + v);
          const h = Math.max(1.2, yb(sum) - y1);
          sum += v;
          return <rect key={`${i}${p}`} data-part={p} x={left + i * cw + (cw - bw) / 2} y={y1} width={bw} height={h} rx={bw > 4 ? 1 : 0} style={{ fill: partColor(p) }} opacity={off ? 0.25 : focus?.k === "part" && focus.part !== p ? 0.15 : 1} />;
        });
      })}
      {selected !== undefined && steps[selected] && (
        <>
          <rect x={x(selected)} y={TOP} width={Math.max(2, cw / bin)} height={barEnd - TOP} style={{ fill: "var(--sel)", opacity: 0.1 }} />
          <circle cx={x(selected) + cw / bin / 2} cy={y(steps[selected].pct)} r={5} strokeWidth={2} style={{ fill: "var(--card)", stroke: "var(--sel)" }} />
        </>
      )}
      <text x={left - 7} y={events + 4} textAnchor="end">Events</text>
      {marksOf(m, g).map((k) => {
        const [first] = k.events;
        const text = k.events.slice(0, 5).map((e) => `${EVENT_LABEL[e.kind]}: ${titleOf(e.block, m.labelOf(e.block))}`).join("\n") + (k.events.length > 5 ? `\nand ${k.events.length - 5} more` : "");
        return (
          <g key={k.x} transform={`translate(${k.x},${events})`} className="ev" data-testid="chart-event" data-kind={first!.kind} data-tip={text} opacity={k.request > r ? 0.3 : 1}
            onClick={(e) => { e.stopPropagation(); if (k.events.length > 1) openRequest(m, first!.block.request ?? 0); else openBlock(m, first!.block); }}>
            <rect x={-7} y={-8} width={14} height={16} fill="transparent" />
            {GLYPH[first!.kind]}
          </g>
        );
      })}
      <text x={left - 7} y={reqs + 4} textAnchor="end">Req</text>
      {steps.map((s, i) => i % every === 0 && <text key={i} x={x(i) + cw / bin / 2} y={reqs + 4} textAnchor="middle" className={i === r ? "cur" : undefined}>{s.request}</text>)}
      {spans.map((s, i) => {
        const width = x(s.b) - x(s.a);
        const text = width >= 48 ? turnName(s.turn).replace("Startup", "Start") : s.turn > 0 ? `T${s.turn}` : "S";
        const tw = text.length * 7;
        const cx = x(s.a) + width / 2;
        const show = cx - tw / 2 > labelEnd + 3;
        if (show) labelEnd = cx + tw / 2;
        const prompt = m.data.turns.find((t) => t.index === s.turn)?.prompt;
        return (
          <g key={i}>
            <line x1={x(s.a) + Math.min(3, width / 4)} x2={x(s.b) - Math.min(3, width / 4)} y1={turns - 12} y2={turns - 12} style={{ stroke: "var(--line2)" }} />
            {show && <text x={cx} y={turns + 2} textAnchor="middle" className={focus?.k === "turn" && focus.turn === s.turn ? "turn cur" : "turn"} data-tip={prompt || turnName(s.turn)} onClick={(e) => { e.stopPropagation(); toggle({ k: "turn", turn: s.turn }); }}>{text}</text>}
          </g>
        );
      })}
    </>
  );
});

function Tip({ m, r, x, w }: { m: Moment; r: number; x: number; w: number }): JSX.Element {
  const s = m.steps[r]!;
  const bad = (m.events.get(r) ?? []).filter((e) => e.kind === "failed" || e.kind === "denied");
  const parts = [...partsOf(m, s.addedBy)].sort((a, b) => b[1] - a[1]);
  const prompt = m.data.turns.find((t) => t.index === s.turn)?.prompt;
  return (
    <div className="chart-tip" style={x + 290 > w ? { right: `${w - x + 14}px` } : { left: `${x + 14}px` }} data-testid="chart-tip">
      <b>Request {r}{r ? `, turn ${s.turn}` : ", startup"}</b>
      {r > 0 && prompt && <div className="clip">{prompt}</div>}
      <div>{fmtTokens(s.used)} used, {s.pct.toFixed(2)}% of the window{s.estimated && r > 0 && " (estimated)"}</div>
      {r > 0 && <div>+{fmtTokens(s.added)} in this request{m.top.has(r) && `, largest: ${label(m, r)}`}</div>}
      {bad.slice(0, 3).map((e) => <div key={e.block.id}>{EVENT_LABEL[e.kind]}: {mid(e.block.title, 30)}</div>)}
      <table><tbody>{parts.map(([p, v]) => <tr key={p}><td><Sw part={p} />{p}</td><td>{r ? "+" : ""}{fmtTokens(v)}</td></tr>)}</tbody></table>
    </div>
  );
}

function Replay(): JSX.Element {
  const m = useMoment();
  const last = m.steps.length - 1;
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const { ms, by } = replayPace(last);
    const t = window.setInterval(() => {
      const next = (getState().replay ?? last) + by;
      setState({ replay: next >= last ? undefined : next });
      if (next >= last) setPlaying(false);
    }, ms);
    return () => window.clearInterval(t);
  }, [playing, last]);
  // Reset filters, or another session, ends the replay.
  const at = useStore((s) => s.replay);
  useEffect(() => {
    if (at === undefined) setPlaying(false);
  }, [at]);
  const s = m.step;
  return (
    <div className="cbar">
      <button type="button" className="btn" data-testid="replay" data-tip="Play the session request by request" disabled={last === 0}
        onClick={() => { if (!playing && m.latest) setState({ replay: 0 }); setPlaying(!playing); }}>
        {playing ? "❚❚ Pause" : "▶ Replay"}
      </button>
      <input type="range" className="scrub" min={0} max={last} value={m.r} disabled={last === 0} aria-label="Show the session as of request" aria-valuetext={`Request ${m.r} of ${last}`} data-testid="scrub"
        onChange={(e) => { setPlaying(false); const v = Number(e.target.value); setState({ replay: v >= last ? undefined : v }); }} />
      <span className="asof" data-testid="as-of">
        As of <b>request {m.r}</b>{m.r ? `, turn ${s.turn}` : ", startup"}: <b>{fmtTokens(s.used)}</b> used ({s.pct.toFixed(2)}%), +{fmtTokens(s.added)} in this request
      </span>
    </div>
  );
}

function Legend(): JSX.Element {
  const m = useMoment();
  const focus = useStore((s) => s.focus);
  const kinds = new Set([...m.events.values()].flatMap((l) => l.map((e) => e.kind)));
  const known = partsOf(m, m.steps.at(-1)!.byType);
  for (const p of m.parts.keys()) known.set(p, 0);
  return (
    <>
      <div className="legend" role="group" aria-label="Harness parts" data-testid="legend">
        {ASPECTS.filter((p) => known.has(p)).map((p) => {
          const on = focus?.k === "part" && focus.part === p;
          return (
            <button key={p} type="button" className={on ? "on" : focus?.k === "part" ? "off" : undefined} aria-pressed={on} data-part={p} data-tip={`${PART_TIP[p]} Click to filter.`} onClick={() => toggle({ k: "part", part: p })}>
              <Sw part={p} />{p} {fmtTokens(m.parts.get(p) ?? 0)}
            </button>
          );
        })}
      </div>
      {kinds.size > 0 && <div className="legend">{(Object.keys(EVENT_LABEL) as EventKind[]).filter((k) => kinds.has(k)).map((k) => <span key={k} className="ev-key"><Gly k={k} />{EVENT_LABEL[k]}</span>)}</div>}
    </>
  );
}

export function ContextChart(): JSX.Element {
  const m = useMoment();
  const focus = useStore((s) => s.focus);
  const sel = useStore((s) => s.sel);
  const [box, w] = useWidth(900);
  const [hover, setHover] = useState<number>();
  const g = geoOf(w, m.steps.length);
  const last = m.steps.length - 1;
  const selected = sel?.k === "req" ? sel.request : sel?.k === "block" ? m.block(sel.id)?.request : undefined;
  const at = Math.min(selected ?? m.r, last);
  const s = m.steps[at]!;

  const colAt = (e: MouseEvent<SVGSVGElement>): number | undefined => {
    const c = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - g.left) / g.cw);
    return c >= 0 && c < g.cols ? c : undefined;
  };
  const onKey = (e: KeyboardEvent): void => {
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = Math.max(0, Math.min(last, to));
    openRequest(m, next);
    setHover(Math.floor(next / g.bin));
  };
  const shown = hover !== undefined && hover < g.cols ? hover : undefined;
  return (
    <section className="card" aria-labelledby="h-chart" data-testid="context-chart">
      <div className="hd">
        <h2 id="h-chart">Context over the session</h2>
        <Info label="About this chart" tip="Line: share of the window used after each request. Bars: tokens that each request added, by part of the harness. Hover for details, click a request to inspect it, use the arrow keys to step." />
      </div>
      <Replay />
      <div className="chart" ref={box}>
        <svg className="plot" width={w} height={g.height} viewBox={`0 0 ${w} ${g.height}`} tabIndex={0} role="slider" aria-label="Requests of the session" aria-valuemin={0} aria-valuemax={last} aria-valuenow={at}
          aria-valuetext={`Request ${at}, ${turnName(s.turn).toLowerCase()}: ${s.pct.toFixed(2)}% of the window used, ${fmtFull(s.added)} tokens added`} data-testid="plot"
          onPointerMove={(e) => setHover(colAt(e))} onPointerLeave={() => setHover(undefined)} onBlur={() => setHover(undefined)} onKeyDown={onKey}
          onClick={(e) => { const c = colAt(e); if (c !== undefined) openRequest(m, requestOf(m, g, c)); }}>
          <Plot m={m} w={w} g={g} focus={focus} selected={selected} />
          {shown !== undefined && <rect x={g.left + shown * g.cw} y={TOP} width={g.cw} height={g.barEnd - TOP} style={{ fill: "var(--ink)", opacity: 0.06, pointerEvents: "none" }} />}
        </svg>
        {shown !== undefined && <Tip m={m} r={requestOf(m, g, shown)} x={g.left + (shown + 0.5) * g.cw} w={w} />}
      </div>
      <Legend />
    </section>
  );
}
