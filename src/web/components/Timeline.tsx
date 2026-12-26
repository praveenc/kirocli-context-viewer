// The timeline (FR-13): context percentage per model request, with turn starts, compactions,
// reverts, model and agent switches, and placeholder points. Markers carry a letter and a title, so
// none relies on color alone, and a hidden table repeats the data as text. A strip under the line
// shows the credits of each request (derived from creditSplit, D-66).
import { useEffect, useRef, useState, type JSX } from "react";
import type { UsagePoint } from "../../core/types.js";
import { fmtCredits, fmtPct } from "../lib/format.js";
import { useStore } from "../lib/store.js";
import { Panel, Prov } from "./common.js";
import "./feed.css";

const H = 120;
const CH = 52; // credit strip height, below the usage chart
const PAD = { l: 42, r: 10, t: 16, b: 14 };
const DOT_LIMIT = 400;
const TEXT_ROWS = 300;

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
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

/** Index of the first point at or after a file line; the last point when none follows. */
function indexForLine(usage: UsagePoint[], line: number): number {
  const i = usage.findIndex((u) => u.line >= line);
  return i < 0 ? usage.length - 1 : i;
}

function creditText(u: UsagePoint): string {
  return u.credits === null ? "credits unknown" : `${fmtCredits(u.credits)} credits`;
}

function pointText(u: UsagePoint): string {
  if (u.placeholder) return "placeholder 20 after a compaction, treated as unknown";
  return u.usagePercentage === null ? "unknown" : fmtPct(u.usagePercentage);
}

function TimelineBody(): JSX.Element {
  const data = useStore((s) => s.data)!;
  const [ref, w] = useWidth();
  const usage = data.usage;
  const n = usage.length;
  const innerW = Math.max(10, w - PAD.l - PAD.r);
  const innerH = H - PAD.t - PAD.b;
  const maxV = usage.reduce((m, u) => (u.usagePercentage !== null && !u.placeholder ? Math.max(m, u.usagePercentage) : m), 0);
  const top = Math.min(100, Math.max(10, Math.ceil(maxV / 10) * 10));
  const x = (i: number): number => PAD.l + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v: number): number => PAD.t + innerH * (1 - Math.min(v, top) / top);
  const hasCredits = usage.some((u) => u.credits !== null);
  const TH = hasCredits ? H + CH : H;
  const maxC = usage.reduce((m, u) => Math.max(m, u.credits ?? 0), 0);
  const cTop = H + 4;
  const cBase = TH - PAD.b;
  const cy = (c: number): number => cBase - (maxC > 0 ? (c / maxC) * (cBase - cTop) : 0);
  const barW = Math.max(1, Math.min(10, (n <= 1 ? innerW : innerW / (n - 1)) * 0.6));
  const reqCredits = usage.reduce((a, u) => a + (u.credits ?? 0), 0);

  // line segments: broken at unknown values and placeholders
  const segs: string[] = [];
  let cur: string[] = [];
  const flush = (): void => {
    if (cur.length > 1) segs.push(cur.join(" "));
    cur = [];
  };
  usage.forEach((u, i) => {
    if (u.placeholder || u.usagePercentage === null) flush();
    else cur.push(`${x(i).toFixed(1)},${y(u.usagePercentage).toFixed(1)}`);
  });
  flush();

  const turnStarts: { turn: number; i: number }[] = [];
  const seen = new Set<number>();
  usage.forEach((u, i) => {
    if (!seen.has(u.turnIndex)) {
      seen.add(u.turnIndex);
      turnStarts.push({ turn: u.turnIndex, i });
    }
  });
  // A turn label near the right edge ends at its marker, so it stays inside the chart.
  const atEnd = (i: number): boolean => x(i) > w - PAD.r - 24;
  const events = data.activity.filter((a) => a.kind === "compaction" || a.kind === "revert");
  const label = `Context usage per model request: ${n} points, ${events.filter((a) => a.kind === "compaction").length} compactions, ${data.markers.length} model or agent switches${hasCredits ? `, ${fmtCredits(reqCredits)} credits over the requests, at most ${fmtCredits(maxC)} for one request` : ""}`;
  const last = usage.slice().reverse().find((u) => u.usagePercentage !== null && !u.placeholder);

  return (
    <Panel title="Usage and credits per request" id="timeline">
      <div className="timeline" data-testid="timeline" ref={ref}>
        {n === 0 ? (
          <p className="muted">No usage figures yet.</p>
        ) : (
          <svg className="fd-tl" viewBox={`0 0 ${w} ${TH}`} width={w} height={TH} role="img" aria-label={`${label}${last ? `, latest ${fmtPct(last.usagePercentage!)}` : ""}`}>
            <line className="axis" x1={PAD.l} x2={w - PAD.r} y1={y(0)} y2={y(0)} />
            <line className="axis" x1={PAD.l} x2={PAD.l} y1={PAD.t} y2={y(0)} />
            <text x={PAD.l - 4} y={y(0) + 3} textAnchor="end">
              0%
            </text>
            <text x={PAD.l - 4} y={PAD.t + 3} textAnchor="end">
              {top}%
            </text>
            {turnStarts.map((t) => (
              <g key={`t${t.turn}`}>
                <line className="marker-turn" data-testid="marker-turn" data-turn={t.turn} x1={x(t.i)} x2={x(t.i)} y1={PAD.t} y2={hasCredits ? cBase : y(0)}>
                  <title>{`Turn ${t.turn} starts`}</title>
                </line>
                {turnStarts.length <= 30 && (
                  <text x={atEnd(t.i) ? x(t.i) - 2 : x(t.i) + 2} y={TH - 3} textAnchor={atEnd(t.i) ? "end" : undefined}>
                    {`T${t.turn}`}
                  </text>
                )}
              </g>
            ))}
            {hasCredits && (
              <g className="credits" data-testid="credit-strip">
                <line className="axis" x1={PAD.l} x2={w - PAD.r} y1={cBase} y2={cBase} />
                <text x={PAD.l - 4} y={cTop + 7} textAnchor="end">
                  {fmtCredits(maxC)}
                </text>
                <text x={PAD.l - 4} y={cBase + 3} textAnchor="end">
                  0
                </text>
                {usage.map((u, i) =>
                  u.credits === null ? null : (
                    <rect key={`c${u.line}`} className="credit-bar" data-testid="credit-bar" data-credits={u.credits} data-turn={u.turnIndex} x={Math.min(w - PAD.r - barW, Math.max(PAD.l, x(i) - barW / 2))} y={cy(u.credits)} width={barW} height={Math.max(u.credits > 0 ? 1 : 0, cBase - cy(u.credits))}>
                      <title>{`Request ${i + 1}, turn ${u.turnIndex}: ${creditText(u)}`}</title>
                    </rect>
                  ),
                )}
              </g>
            )}
            {segs.map((p, i) => (
              <polyline key={i} className="line" points={p} />
            ))}
            {n <= DOT_LIMIT &&
              usage.map((u, i) =>
                u.placeholder || u.usagePercentage === null ? null : (
                  <circle key={u.line} className="dot" cx={x(i)} cy={y(u.usagePercentage)} r={2.5}>
                    <title>{`Request ${i + 1}, turn ${u.turnIndex}: ${fmtPct(u.usagePercentage)}, ${creditText(u)}`}</title>
                  </circle>
                ),
              )}
            {usage.map((u, i) =>
              u.placeholder ? (
                <circle key={`p${u.line}`} className="placeholder" data-testid="placeholder" cx={x(i)} cy={y(u.usagePercentage ?? 0)} r={4}>
                  <title>{`Request ${i + 1}, turn ${u.turnIndex}: ${pointText(u)}`}</title>
                </circle>
              ) : null,
            )}
            {events.map((a) => {
              const px = x(indexForLine(usage, a.line));
              const kind = a.kind;
              return (
                <g key={a.id} className={`marker-${kind}`} data-testid={`marker-${kind}`} data-line={a.line}>
                  <line x1={px} x2={px} y1={PAD.t} y2={y(0)} />
                  <text className="mk-glyph" x={px} y={PAD.t - 4}>
                    {kind === "compaction" ? "C" : "R"}
                  </text>
                  <title>{kind === "compaction" ? `Compaction in turn ${a.turnIndex}` : `Checkpoint revert in turn ${a.turnIndex}`}</title>
                </g>
              );
            })}
            {data.markers.map((m) => {
              const px = x(indexForLine(usage, m.line));
              return (
                <g key={`${m.kind}:${m.line}`} className={`marker-${m.kind}`} data-testid={`marker-${m.kind}`} data-line={m.line} data-turn={m.turnIndex}>
                  <line x1={px} x2={px} y1={PAD.t} y2={y(0)} />
                  <text className="mk-glyph" x={px} y={PAD.t - 4}>
                    {m.kind === "model" ? "M" : "A"}
                  </text>
                  <title>{`${m.kind === "model" ? "Model" : "Agent"} switch in turn ${m.turnIndex}: ${m.from} to ${m.to}`}</title>
                </g>
              );
            })}
          </svg>
        )}
        <div className="fd-legend" aria-hidden="true">
          <span>- - - turn start</span>
          <span>C compaction</span>
          <span>R revert</span>
          <span>M model switch</span>
          <span>A agent switch</span>
          <span>○ placeholder (unknown)</span>
          {hasCredits && (
            <span data-testid="credit-legend">
              ▮ credits per request <Prov p="derived" />
            </span>
          )}
        </div>
        <div className="sr-only" data-testid="timeline-text">
          <p>{label}.</p>
          {data.markers.length + events.length > 0 && (
            <ul>
              {events.map((a) => (
                <li key={a.id}>{`${a.kind === "compaction" ? "Compaction" : "Revert"} in turn ${a.turnIndex}`}</li>
              ))}
              {data.markers.map((m) => (
                <li key={`${m.kind}:${m.line}`}>{`${m.kind === "model" ? "Model" : "Agent"} switch in turn ${m.turnIndex}: ${m.from} to ${m.to}`}</li>
              ))}
            </ul>
          )}
          <table>
            <caption>{n > TEXT_ROWS ? `Context usage, the last ${TEXT_ROWS} of ${n} requests` : "Context usage per model request"}</caption>
            <thead>
              <tr>
                <th>Request</th>
                <th>Turn</th>
                <th>Context used</th>
                <th>Credits</th>
              </tr>
            </thead>
            <tbody>
              {usage.slice(-TEXT_ROWS).map((u, j) => (
                <tr key={u.line}>
                  <td>{n - Math.min(n, TEXT_ROWS) + j + 1}</td>
                  <td>{u.turnIndex}</td>
                  <td>{pointText(u)}</td>
                  <td>{u.credits === null ? "unknown" : fmtCredits(u.credits)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Panel>
  );
}

export function Timeline(): JSX.Element | null {
  const has = useStore((s) => Boolean(s.data));
  return has ? <TimelineBody /> : null;
}
