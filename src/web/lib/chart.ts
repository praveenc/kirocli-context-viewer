// Pure helpers of the context chart. No DOM.
import type { Block } from "../../core/types.js";

/** The largest block of each request, by characters, so an evicted block still counts. */
export function topBlocks(blocks: Block[]): Map<number, Block> {
  const out = new Map<number, Block>();
  for (const b of blocks) {
    if (b.request === undefined || b.request === 0 || b.type === "unattributed") continue;
    const t = out.get(b.request);
    if (!t || b.chars > t.chars) out.set(b.request, b);
  }
  return out;
}

const TOPS = [5, 10, 15, 20, 25, 30, 40, 50, 75, 100];

/** The end of the axis, in percent of the window: the next step above the highest point. */
export function axisTop(maxPct: number): number {
  return TOPS.find((s) => s >= maxPct * 1.08) ?? 100;
}

/** The distance between two grid lines of the percent axis: 3 to 6 lines. */
export function axisStep(top: number): number {
  return [1, 2, 5, 10, 25].find((s) => top / s <= 5) ?? 25;
}

/** A label of the chart: its left and right end, and its baseline. */
export interface LabelBox {
  x1: number;
  x2: number;
  y: number;
}

const LINE = 15;

/**
 * A place for a label of a jump: next to the step at `at`, on the left if there is room, always above
 * the line and clear of the labels in `placed`. `from` and `to` are the heights of the step, and
 * `lineTop` gives the highest point of the line between two positions. Undefined when nothing near is free.
 */
export function placeLabel(width: number, at: number, from: number, to: number, area: { left: number; right: number; top: number }, lineTop: (x1: number, x2: number) => number, placed: LabelBox[]): LabelBox | undefined {
  let best: (LabelBox & { cost: number }) | undefined;
  for (const x1 of [at - 6 - width, at + 5]) {
    const x2 = x1 + width;
    if (x1 < area.left || x2 > area.right) continue;
    for (let k = 0; k < 4; k++) {
      const y = lineTop(x1, x2) - 9 - k * LINE;
      if (y < area.top) break;
      if (placed.some((p) => Math.abs(p.y - y) < LINE && x1 < p.x2 + 6 && x2 + 6 > p.x1)) continue;
      const cost = Math.max(0, Math.min(from, to) - y);
      if (!best || cost < best.cost) best = { x1, x2, y, cost };
      break;
    }
  }
  return best && { x1: best.x1, x2: best.x2, y: best.y };
}

/** The end of a token axis: a round number times a power of ten. */
export function niceTop(max: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, max)));
  return ([1, 2, 3, 4, 5, 6, 8].find((s) => s * p >= max) ?? 10) * p;
}

/** The pace of a replay: at most 0.65 s for one tick, and about 12 s in all. */
export function replayPace(requests: number): { ms: number; by: number } {
  const ms = Math.max(200, Math.min(650, 12_000 / Math.max(1, requests)));
  return { ms, by: Math.max(1, Math.ceil((requests * ms) / 12_000)) };
}

/** Columns that one mark stands for, so a mark is never thinner than `minWidth` px. */
export function binSize(columns: number, width: number, minWidth = 2.5): number {
  return Math.max(1, Math.ceil((columns * minWidth) / Math.max(1, width)));
}

/** Shorten the middle of a text: the start and the end of a path or a command say the most. */
export function mid(s: string, n = 44): string {
  return s.length > n ? `${s.slice(0, Math.ceil(n * 0.62))}…${s.slice(-Math.floor(n * 0.35))}` : s;
}
