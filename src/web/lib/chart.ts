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
