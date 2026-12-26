// The columns of the context chart: one per model request, with the tokens of each group and what
// the request added. Pure functions, no DOM.
import type { Block, GroupId, GroupTokens, UsagePoint, WindowState } from "../../core/types.js";

/** Bottom to top. The order keeps neighbours apart for readers with a color vision deficiency. */
export const GROUPS: readonly GroupId[] = ["always-on", "tool-io", "conversation", "on-demand", "other"];

export interface Column {
  /** Session-wide request number. 0 is the state before the first request. */
  request: number;
  turn: number;
  groups: GroupTokens;
  total: number;
  /** Tokens added since the column before. Never negative: a compaction adds nothing. */
  added: number;
  /** The figure is an estimate: after a compaction, or for blocks that no request has counted yet. */
  estimated: boolean;
}

const sum = (g: GroupTokens): number => GROUPS.reduce((s, k) => s + g[k], 0);

/**
 * Request 0 holds what loaded before the first prompt, so request 1 adds only the rest. Blocks that
 * came after the last usage figure form one more, estimated column.
 */
export function columnsOf(usage: UsagePoint[], window: WindowState): Column[] {
  const startup = usage[0]?.groups["always-on"] ?? window.groups["always-on"];
  const out: Column[] = [
    { request: 0, turn: 0, groups: { "always-on": startup, "tool-io": 0, conversation: 0, "on-demand": 0, other: 0 }, total: startup, added: 0, estimated: false },
  ];
  const push = (request: number, turn: number, groups: GroupTokens, estimated: boolean): void => {
    const total = sum(groups);
    out.push({ request, turn, groups, total, added: Math.max(0, total - out.at(-1)!.total), estimated });
  };
  usage.forEach((u, i) => push(i + 1, u.turnIndex, u.groups, u.placeholder || u.usagePercentage === null));
  const now = sum(window.groups);
  if (now - out.at(-1)!.total > 1) push(usage.length + 1, usage.at(-1)?.turnIndex ?? 1, window.groups, true);
  return out;
}

/** The column that added the most, or undefined when nothing was added. */
export function biggestJump(cols: Column[]): Column | undefined {
  let best: Column | undefined;
  for (const c of cols) if (c.added > 0 && (!best || c.added > best.added)) best = c;
  return best;
}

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

/** The end of the axis, in percent of the window: the next step above the highest column. */
export function axisTop(maxPct: number): number {
  return [4, 10, 20, 40, 60, 80].find((s) => maxPct <= s * 0.97) ?? 100;
}

/** Milliseconds per column in a replay: a readable step, and no more than about 12 s in all. */
export function replayStep(columns: number): number {
  return Math.max(40, Math.min(700, 12_000 / Math.max(1, columns)));
}

/** Columns that one mark stands for, so a mark is never thinner than `minWidth` px. */
export function binSize(columns: number, width: number, minWidth = 2.5): number {
  return Math.max(1, Math.ceil((columns * minWidth) / Math.max(1, width)));
}
