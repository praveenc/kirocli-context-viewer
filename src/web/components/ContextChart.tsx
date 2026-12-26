// The context chart: three lanes on one request axis. Stacked bands show what fills the window,
// bars show what each request added, and marks show the calls that failed, were blocked or were
// cancelled. A band filters the list; a bar or a mark also opens the item it stands for. Replay
// draws the columns one by one (D-115). It changes this panel only.
import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent, type PointerEvent } from "react";
import { consumerKey, isBad, isCallBlock } from "../../core/ledger/consumers.js";
import type { Block, GroupId } from "../../core/types.js";
import { go } from "../lib/api.js";
import { axisTop, biggestJump, binSize, columnsOf, GROUPS, replayStep, topBlocks, type Column } from "../lib/chart.js";
import { fmtPct, fmtTokens, GROUP_LABEL } from "../lib/format.js";
import { getState, setState, useNumberStyle, useStore, type SessionData } from "../lib/store.js";
import { Icon } from "./Icon.js";
import "./dashboard.css";

const TOP = 14;
const ADDED_H = 52;
const CALLS_H = 28;
const GAP = 14;
const AXIS_H = 22;
const LEFT = 46;

const STATUS_WORD: Record<string, string> = { failed: "failed", denied: "blocked", cancelled: "cancelled" };

/** A column of the drawing: one request, or a few when there are more requests than pixels. */
interface Bin {
  /** The last request of the bin: the level at its end. */
  col: Column;
  /** The request of the bin that added the most. */
  peak: Column;
  first: number;
}

function binsOf(cols: Column[], width: number): Bin[] {
  const k = binSize(cols.length, width);
  const out: Bin[] = [];
  for (let i = 0; i < cols.length; i += k) {
    const part = cols.slice(i, i + k);
    out.push({ col: part.at(-1)!, first: part[0]!.request, peak: part.reduce((a, b) => (b.added > a.added ? b : a)) });
  }
  return out;
}

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((es) => {
      const cw = Math.floor(es[0]?.contentRect.width ?? 0);
      if (cw > 50) setW(cw);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function toggleGroup(id: GroupId): void {
  const s = getState().sel;
  setState({ sel: s?.k === "group" && s.id === id ? undefined : { k: "group", id } });
}

/** The requests of the open item: a call, a message or every block of a row. */
function openRequests(data: SessionData, selectedId: string | undefined, row: { mode: "item" | "tool" | "server" | "type"; id: string } | undefined): Set<number> {
  const b = selectedId ? data.byId.get(selectedId) : undefined;
  const mine = (x: Block): boolean => (b ? x === b || (x.call !== undefined && x.call.id === b.call?.id) : row !== undefined && x.inWindow && consumerKey(x, row.mode)?.id === row.id);
  const out = new Set<number>();
  if (b || row) for (const x of data.blocks) if (x.request !== undefined && mine(x)) out.add(x.request);
  return out;
}

function name(b: Block): string {
  return b.call ? `${b.call.tool} ${b.call.target}`.trim() : b.title;
}

/** A failed call is a cross, a blocked one a square and a cancelled one a circle. */
function MarkShape({ status, x, y }: { status: string; x: number; y: number }): JSX.Element {
  if (status === "failed") return <path className="mark-failed" d={`M${x - 4.5},${y - 4.5}L${x + 4.5},${y + 4.5}M${x + 4.5},${y - 4.5}L${x - 4.5},${y + 4.5}`} />;
  if (status === "denied") return <rect className="mark-denied" x={x - 4.5} y={y - 4.5} width={9} height={9} />;
  return <circle className="mark-cancelled" cx={x} cy={y} r={4.5} />;
}

function Body({ data }: { data: SessionData }): JSX.Element {
  useNumberStyle();
  const sel = useStore((s) => s.sel);
  const selectedId = useStore((s) => s.selectedId);
  const selectedRow = useStore((s) => s.selectedRow);
  const [ref, width] = useWidth();
  const [cursor, setCursor] = useState<number | null>(null);
  // The last column that a replay shows, or null when the chart shows them all.
  const [shown, setShown] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const playButton = useRef<HTMLButtonElement>(null);
  const { usage, window: win, blocks } = data;

  const cols = useMemo(() => columnsOf(usage, win), [usage, win]);
  const tops = useMemo(() => topBlocks(blocks), [blocks]);
  const open = useMemo(() => openRequests(data, selectedId, selectedRow), [data, selectedId, selectedRow]);
  const failed = useMemo(() => {
    const out = new Map<number, Block[]>();
    for (const b of blocks) {
      if (!b.call || !isCallBlock(b) || !isBad(b) || b.request === undefined) continue;
      const list = out.get(b.request);
      if (list) list.push(b);
      else out.set(b.request, [b]);
    }
    return out;
  }, [blocks]);

  const wide = width >= 560;
  const right = wide ? 100 : 12;
  const plotW = width - LEFT - right;
  const plotH = Math.max(150, Math.min(280, Math.round(width * 0.3)));
  const bins = useMemo(() => binsOf(cols, plotW), [cols, plotW]);
  const n = bins.length;
  const cw = plotW / n;
  const replaying = shown !== null;
  const end = shown === null ? n - 1 : Math.min(shown, n - 1);
  useEffect(() => {
    if (!playing) return;
    const t = window.setTimeout(() => {
      if (end < n - 1) setShown(end + 1);
      else stop();
    }, replayStep(n));
    return () => window.clearTimeout(t);
  }, [playing, end, n]);
  function stop(): void {
    setPlaying(false);
    setShown(null);
  }
  function play(): void {
    if (!replaying) {
      setCursor(null);
      setShown(0);
    }
    setPlaying(!playing);
  }
  const size = win.sizeTokens || 1;
  const maxPct = (cols.reduce((m, c) => Math.max(m, c.total), 0) / size) * 100;
  const topPct = axisTop(maxPct);
  const x = (i: number): number => LEFT + i * cw;
  const y = (tokens: number): number => TOP + plotH * (1 - Math.min(1, ((tokens / size) * 100) / topPct));
  const base = TOP + plotH;
  const addedTop = base + GAP;
  const addedBase = addedTop + ADDED_H;
  const callsY = addedBase + 6 + CALLS_H / 2;
  const axisY = addedBase + 6 + CALLS_H;
  const H = axisY + AXIS_H;
  const jump = biggestJump(cols);
  const maxAdded = jump?.added ?? 1;
  const last = cols.at(-1)!;
  const binOf = (request: number): number => bins.findIndex((b) => request >= b.first && request <= b.col.request);

  const barW = Math.min(36, Math.max(1, cw * 0.7));
  const jumpBin = jump ? binOf(jump.request) : -1;
  // The label sits beside the bar, on the side that has room.
  const jumpLeft = x(jumpBin + 1) > width - right - 60;

  // Stacked step areas, bottom to top. Every group of the session keeps its place in a replay.
  const drawn = bins.slice(0, end + 1);
  const below = bins.map(() => 0);
  const bands = GROUPS.flatMap((g) => {
    const lo = below.slice();
    bins.forEach((b, i) => (below[i]! += b.col.groups[g]));
    if (bins.every((b) => b.col.groups[g] <= 0)) return [];
    const at = (i: number, v: number): string => `${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    const up = drawn.flatMap((_, i) => [at(i, below[i]!), at(i + 1, below[i]!)]);
    const down = drawn.flatMap((_, i) => [at(i, lo[i]!), at(i + 1, lo[i]!)]).reverse();
    return [{ g, d: `M${up.join("L")}L${down.join("L")}Z`, mid: (y(below[n - 1]!) + y(lo[n - 1]!)) / 2, tokens: bins[end]!.col.groups[g] }];
  });
  // Labels at the right edge, pushed up where bands are thin.
  let floor = base + 8;
  const labels = wide && !replaying
    ? bands.filter((b) => b.tokens > 0).map((b) => {
        const at = Math.min(b.mid, floor - 14);
        floor = at;
        return { g: b.g, at };
      })
    : [];

  // A turn label at the first column of each turn, where it fits.
  const turns: { turn: number; i: number; label: boolean }[] = [];
  let lastLabel = -99;
  bins.forEach((b, i) => {
    if (b.col.turn === 0 || (i > 0 && bins[i - 1]!.col.turn === b.col.turn)) return;
    const label = x(i) - lastLabel > 30;
    if (label) lastLabel = x(i);
    turns.push({ turn: b.col.turn, i, label });
  });

  const events = [
    ...data.activity.filter((a) => a.kind === "compaction" || a.kind === "revert").map((a) => ({ key: a.id, line: a.line, glyph: a.kind === "compaction" ? "C" : "R", text: `${a.kind === "compaction" ? "Compaction" : "Checkpoint revert"} in turn ${a.turnIndex}` })),
    ...data.markers.map((m) => ({ key: `${m.kind}${m.line}`, line: m.line, glyph: m.kind === "model" ? "M" : "A", text: `${m.kind === "model" ? "Model" : "Agent"} switch in turn ${m.turnIndex}: ${m.from} to ${m.to}` })),
  ].map((e) => {
    const i = usage.findIndex((u) => u.line >= e.line);
    return { ...e, i: Math.max(0, binOf(i < 0 ? last.request : i + 1)) };
  });

  function openRequest(c: Column): void {
    if (c.request === 0) {
      setState({ drawer: "startup" });
      return;
    }
    setState({ sel: { k: "turn", turn: c.turn } });
    const b = tops.get(c.request);
    if (b) go(data.id, b.id);
  }
  function openMark(b: Block): void {
    setState({ sel: { k: "failed", tool: b.call!.tool } });
    go(data.id, b.id);
  }
  function onMove(e: PointerEvent<SVGSVGElement>): void {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const i = Math.floor((px - LEFT) / cw);
    setCursor(i >= 0 && i <= end ? i : null);
  }
  function onKey(e: KeyboardEvent<HTMLDivElement>): void {
    if (e.target !== e.currentTarget) return;
    const at = cursor ?? end;
    const to = e.key === "ArrowLeft" ? Math.max(0, cursor === null ? at : at - 1) : e.key === "ArrowRight" ? Math.min(end, at + 1) : e.key === "Home" ? 0 : e.key === "End" ? end : null;
    if (to !== null) {
      e.preventDefault();
      setCursor(to);
    } else if ((e.key === "Enter" || e.key === " ") && cursor !== null) {
      e.preventDefault();
      openRequest(bins[cursor]!.peak);
    }
  }

  // A replay reads out its newest column, unless the reader points at another one.
  const spot = cursor !== null && cursor <= end ? cursor : replaying ? end : null;
  const at = spot === null ? undefined : bins[spot]!;
  const cursorX = spot === null ? 0 : x(spot) + cw / 2;
  const topAt = at ? tops.get(at.peak.request) : undefined;
  const failedAt = at ? cols.slice(cols.indexOf(cols.find((c) => c.request === at.first)!), cols.indexOf(at.col) + 1).reduce((s, c) => s + (failed.get(c.request)?.length ?? 0), 0) : 0;
  const openBins = [...new Set([...open].map(binOf))].filter((i) => i >= 0 && i <= end);
  const selTurn = sel?.k === "turn" ? sel.turn : undefined;
  const selBins = selTurn === undefined ? [] : bins.flatMap((b, i) => (b.col.turn === selTurn ? [i] : []));
  const markCount = [...failed.values()].reduce((s, l) => s + l.length, 0);
  const summary = `Context by group over ${last.request} requests and ${data.turns.length} turns. Now ${fmtPct(win.usagePercentage)} of the window. ${jump ? `The biggest jump is ${fmtTokens(jump.added)} tokens in turn ${jump.turn}.` : ""} ${markCount} calls failed, were blocked or were cancelled.`;

  return (
    <section className="card" id="context" aria-labelledby="context-title">
      <header className="card-head">
        <h2 id="context-title">Context over time</h2>
        <span className="hint">Click a band to filter, a bar to open what that request added, a mark to open the call.</span>
        <span className="replay">
          {replaying && <button type="button" className="btn small" onClick={() => { stop(); playButton.current?.focus(); }} data-testid="replay-stop">Stop</button>}
          <button ref={playButton} type="button" className="btn small" onClick={play} disabled={n < 2} title="Draw the chart request by request" data-testid="replay">
            <Icon name={playing ? "pause" : "play"} size={14} />
            {playing ? "Pause" : replaying ? "Resume" : "Replay"}
          </button>
        </span>
      </header>
      <div className="chips" role="group" aria-label="Filter by group">
        {bands.map((b) => {
          const on = sel?.k === "group" && sel.id === b.g;
          return (
            <button key={b.g} type="button" className={sel?.k === "group" && !on ? "chip dim" : "chip"} aria-pressed={on} onClick={() => toggleGroup(b.g)} data-testid="group-chip" data-group={b.g}>
              <span className="chip-swatch" data-group={b.g} />
              {GROUP_LABEL[b.g]} <span className="chip-n">{fmtTokens(b.tokens)}</span>
            </button>
          );
        })}
      </div>
      <div
        className="chart"
        ref={ref}
        tabIndex={0}
        role="group"
        aria-label={`${summary} Use the left and right arrow keys to read each request, and Enter to open it.`}
        data-testid="context-chart"
        onKeyDown={onKey}
        onBlur={() => setCursor(null)}
      >
        <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} aria-hidden="true" onPointerMove={onMove} onPointerLeave={() => setCursor(null)}>
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <g key={f}>
              <line className={f === 1 && topPct === 100 ? "limit" : "grid"} x1={LEFT} x2={width - right} y1={base - plotH * f} y2={base - plotH * f} />
              <text x={LEFT - 8} y={base - plotH * f + 4} textAnchor="end">{`${topPct * f}%`}</text>
            </g>
          ))}
          {selBins.length > 0 && <rect className="turn-shade" x={x(selBins[0]!)} y={TOP} width={selBins.length * cw} height={axisY - TOP} />}
          {bands.map((b) => (
            <path key={b.g} className="band" data-testid="band" data-group={b.g} d={b.d} opacity={sel?.k === "group" && sel.id !== b.g ? 0.2 : 1} onClick={() => toggleGroup(b.g)} />
          ))}
          {labels.map((l) => (
            <text key={l.g} className="band-label" x={x(n) + 8} y={l.at + 4}>{GROUP_LABEL[l.g]}</text>
          ))}
          {events.filter((e) => e.i <= end).map((e) => (
            <g key={e.key} className="event" data-testid="chart-event">
              <line x1={x(e.i)} x2={x(e.i)} y1={TOP} y2={base} />
              <text x={x(e.i)} y={TOP - 3} textAnchor="middle">{e.glyph}</text>
              <title>{e.text}</title>
            </g>
          ))}

          <text x={LEFT - 8} y={addedTop + 10} textAnchor="end">Added</text>
          <line className="grid" x1={LEFT} x2={x(n)} y1={addedBase} y2={addedBase} />
          {drawn.map((b, i) => {
            const c = b.peak;
            if (c.request === 0 || c.added <= 0) return null;
            const h = Math.max(1.5, (c.added / maxAdded) * (ADDED_H - 6));
            const big = c === jump;
            return (
              <g key={c.request} className="bar" data-testid="bar" data-request={c.request} data-turn={c.turn} data-big={big || undefined} onClick={() => openRequest(c)}>
                <rect className="hit" x={x(i)} y={addedTop} width={cw} height={ADDED_H} />
                <rect className={big ? "bar-fill big" : openBins.includes(i) ? "bar-fill open" : "bar-fill"} x={x(i) + (cw - barW) / 2} y={addedBase - h} width={barW} height={h} rx={Math.min(2, barW / 2)} />
              </g>
            );
          })}
          {jump && jumpBin >= 0 && jumpBin <= end && (
            <text className="jump-label" x={jumpLeft ? x(jumpBin) + (cw - barW) / 2 - 6 : x(jumpBin) + (cw + barW) / 2 + 6} y={addedTop + 24} textAnchor={jumpLeft ? "end" : undefined}>{`+${fmtTokens(jump.added)}`}</text>
          )}

          <text x={LEFT - 8} y={callsY + 4} textAnchor="end">Calls</text>
          <line className="grid" x1={LEFT} x2={x(n)} y1={callsY} y2={callsY} />
          {drawn.map((b, i) => {
            const list: Block[] = [];
            for (let r = b.first; r <= b.col.request; r++) list.push(...(failed.get(r) ?? []));
            if (!list.length) return null;
            // Side by side when they fit, else one mark per status with its count.
            const fits = list.length * 14 <= cw;
            const marks = fits ? list.map((m) => ({ b: m, count: 1 })) : [...new Set(list.map((m) => m.status!))].map((st) => ({ b: list.find((m) => m.status === st)!, count: list.filter((m) => m.status === st).length }));
            const step = fits ? 14 : 26;
            return marks.map((m, k) => {
              const cx = x(i) + cw / 2 + (k - (marks.length - 1) / 2) * step;
              const dim = sel?.k === "failed" && sel.tool !== undefined && sel.tool !== m.b.call!.tool;
              const word = STATUS_WORD[m.b.status!];
              return (
                <g key={m.b.id} className="mark" data-testid="mark" data-status={m.b.status} data-block={m.b.id} data-count={m.count} opacity={dim ? 0.3 : 1} onClick={() => openMark(m.b)}>
                  <rect className="hit" x={cx - 10} y={callsY - 12} width={m.count > 1 ? 26 : 20} height={24} />
                  <MarkShape status={m.b.status!} x={cx} y={callsY} />
                  {m.count > 1 && <text x={cx + 8} y={callsY + 4}>{m.count}</text>}
                  <title>{m.count > 1 ? `${m.count} calls ${word} in turn ${m.b.turnIndex}` : `${name(m.b)}, ${word}${m.b.call!.reason ? `: ${m.b.call!.reason}` : ""}`}</title>
                </g>
              );
            });
          })}

          {turns.filter((t) => t.i <= end).map((t) => (
            <g key={t.turn}>
              <line className="tick" data-testid="turn-tick" x1={x(t.i)} x2={x(t.i)} y1={axisY} y2={axisY + 5} />
              {t.label && <text x={x(t.i) > width - right - 24 ? x(t.i) - 2 : x(t.i) + 3} textAnchor={x(t.i) > width - right - 24 ? "end" : undefined} y={axisY + 15}>{`T${t.turn}`}</text>}
            </g>
          ))}

          {openBins.map((i) => (
            <g key={i} className="open-item" data-testid="open-item">
              <line x1={x(i) + cw / 2} x2={x(i) + cw / 2} y1={y(bins[i]!.col.total)} y2={addedBase} />
              <circle cx={x(i) + cw / 2} cy={y(bins[i]!.col.total)} r={4.5} />
            </g>
          ))}
          {at && <line className="crosshair" x1={cursorX} x2={cursorX} y1={TOP} y2={axisY} />}
        </svg>
        <div className={at ? "chart-tip on" : "chart-tip"} role="status" aria-live={playing ? "off" : undefined} style={at ? (cursorX > width / 2 ? { right: width - cursorX + 12 } : { left: cursorX + 12 }) : undefined}>
          {at && (
            <>
              <b>{at.col.request === 0 ? "Startup" : `Turn ${at.col.turn}`}</b>
              {at.col.request > 0 && `, ${at.first === at.col.request ? `request ${at.col.request}` : `requests ${at.first} to ${at.col.request}`}`}
              <br />
              {`${fmtPct((at.col.total / size) * 100)} used, ${fmtTokens(at.col.total)} tokens${at.col.estimated ? ", estimated" : ""}`}
              {at.peak.added > 0 && (
                <>
                  <br />
                  {`+${fmtTokens(at.peak.added)} added${at.first === at.col.request ? "" : ` by request ${at.peak.request}`}`}
                </>
              )}
              {topAt && (
                <>
                  <br />
                  Largest: <code>{name(topAt).slice(0, 80)}</code>
                </>
              )}
              {failedAt > 0 && (
                <>
                  <br />
                  {`${failedAt} failed, blocked or cancelled`}
                </>
              )}
            </>
          )}
        </div>
      </div>
      <div className="chart-keys" aria-hidden="true">
        <span><svg width="12" height="12"><MarkShape status="failed" x={6} y={6} /></svg>Failed</span>
        <span><svg width="12" height="12"><MarkShape status="denied" x={6} y={6} /></svg>Blocked</span>
        <span><svg width="12" height="12"><MarkShape status="cancelled" x={6} y={6} /></svg>Cancelled</span>
        <span><svg width="12" height="12"><rect className="bar-fill big" x="3" y="1" width="6" height="10" rx="1.5" /></svg>Biggest jump</span>
        {open.size > 0 && <span><svg width="12" height="12" className="open-item"><circle cx="6" cy="6" r="4.5" /></svg>Open in the inspector</span>}
        {[...new Set(events.map((e) => e.glyph))].map((g) => (
          <span key={g}><b>{g}</b>{{ C: "Compaction", R: "Revert", M: "Model switch", A: "Agent switch" }[g]}</span>
        ))}
      </div>
    </section>
  );
}

export function ContextChart(): JSX.Element | null {
  const data = useStore((s) => s.data);
  return data ? <Body data={data} /> : null;
}
