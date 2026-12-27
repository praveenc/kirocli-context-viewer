// The state of the window at any request, for the chart and the replay, and what is inside a block.
// Pure and free of Node modules: the UI runs these over the data of the stream.
import type { Block, BlockTypeDef, UsagePoint, WindowState } from "../types.js";
import { isCallBlock } from "./consumers.js";

type ByType = Record<string, number>;

/** The window after one request. Step 0 is what loaded before the first request. */
export interface Step {
  request: number;
  turn: number;
  used: number;
  /** Percent of the window. */
  pct: number;
  byType: ByType;
  /** Tokens added since the step before. Never negative: a compaction adds nothing. */
  added: number;
  /** `added`, split by block type. */
  addedBy: ByType;
  /** No reported usage figure: after a compaction, or for blocks that no request has counted yet. */
  estimated: boolean;
}

/**
 * Each breakdown moves some tokens between types. So the split of `added` takes the types that grew
 * and scales them to the tokens that the request really added.
 */
function growth(now: ByType, before: ByType, added: number): ByType {
  const up = Object.entries(now).flatMap(([t, v]) => (v > (before[t] ?? 0) ? [[t, v - (before[t] ?? 0)] as const] : []));
  const sum = up.reduce((s, [, v]) => s + v, 0);
  return sum > 0 && added > 0 ? Object.fromEntries(up.map(([t, v]) => [t, (v * added) / sum])) : {};
}

const inMain = (b: Block): boolean => b.scope === "main";

export function stepsOf(usage: UsagePoint[], window: WindowState, blocks: Block[], types: Map<string, BlockTypeDef>): Step[] {
  const size = window.sizeTokens;
  const now: ByType = {};
  for (const b of blocks) if (inMain(b) && b.inWindow && b.tokens > 0) now[b.type] = (now[b.type] ?? 0) + b.tokens;
  const startup = usage[0]?.groups["always-on"] ?? window.groups["always-on"];
  const first: ByType = {};
  let split = 0;
  for (const [t, v] of Object.entries(usage[0]?.byType ?? now)) {
    if (types.get(t)?.group !== "always-on") continue;
    first[t] = v;
    split += v;
  }
  if (startup - split > 0.5) first.unattributed = startup - split;
  const out: Step[] = [{ request: 0, turn: 0, used: startup, pct: size > 0 ? (startup / size) * 100 : 0, byType: first, added: startup, addedBy: first, estimated: !usage.length }];
  const push = (request: number, turn: number, used: number, byType: ByType, estimated: boolean): void => {
    const last = out.at(-1)!;
    const added = Math.max(0, used - last.used);
    out.push({ request, turn, used, pct: size > 0 ? (used / size) * 100 : 0, byType, added, addedBy: growth(byType, last.byType, added), estimated });
  };
  for (const u of usage) push(u.request, u.turnIndex, u.used, u.byType, u.usagePercentage === null);
  // Blocks that came after the last usage figure form one more step, and so does a compaction: the
  // window is smaller before Kiro CLI writes the next figure.
  const used = Object.values(now).reduce((s, v) => s + v, 0);
  const next = blocks.findLast((b) => inMain(b) && b.request === usage.length + 1);
  if (Math.abs(used - out.at(-1)!.used) > 1 && (next || !window.usageKnown)) push(usage.length + 1, next?.turnIndex ?? usage.at(-1)?.turnIndex ?? 1, used, now, true);
  return out;
}

/** Main blocks that the session had at a request, in the window or not. */
export function seenAt(blocks: Block[], step: Step): Block[] {
  return blocks.filter((b) => inMain(b) && (b.request ?? 0) <= step.request);
}

/**
 * The blocks in the window after a request. The stream has only today's block sizes, so an earlier
 * step shares the tokens that each type had then over its blocks, by characters. The sum is the
 * figure of that step; the size of one block is an estimate.
 */
export function blocksAt(blocks: Block[], step: Step, latest: boolean): Block[] {
  if (latest) return blocks.filter((b) => inMain(b) && b.inWindow);
  const then = seenAt(blocks, step).filter((b) => b.type !== "unattributed" && (b.evictedAt === undefined || b.evictedAt > step.request));
  const sums = new Map<string, { chars: number; n: number }>();
  for (const b of then) {
    const s = sums.get(b.type) ?? { chars: 0, n: 0 };
    s.chars += b.chars;
    s.n += 1;
    sums.set(b.type, s);
  }
  const sized = (b: Block, tokens: number): Block => ({
    ...b,
    tokens,
    inWindow: true,
    pctOfUsed: step.used > 0 ? (tokens / step.used) * 100 : 0,
    pctOfWindow: step.used > 0 ? (tokens / step.used) * step.pct : 0,
    provenance: { ...b.provenance, tokens: "estimated" },
  });
  const out = then.map((b) => {
    const s = sums.get(b.type)!;
    return sized(b, (step.byType[b.type] ?? 0) * (s.chars > 0 ? b.chars / s.chars : 1 / s.n));
  });
  const rest = step.used - out.reduce((s, b) => s + b.tokens, 0);
  if (rest > 0.5) {
    out.push(sized({ id: "unattributed:then", type: "unattributed", group: "other", category: "other", title: "Unattributed", chars: 0, tokens: 0, pctOfWindow: 0, pctOfUsed: 0, provenance: { chars: "estimated", tokens: "estimated" }, inWindow: true, scope: "main", meta: {} }, rest));
  }
  return out;
}

/** What a session did up to a request: the evidence for "never used". */
export interface Activity {
  /** Calls per tool label. */
  calls: Map<string, number>;
  mcpCalls: number;
  skills: Set<string>;
}

export function activityOf(seen: Block[]): Activity {
  const a: Activity = { calls: new Map(), mcpCalls: 0, skills: new Set() };
  for (const b of seen) {
    if (typeof b.meta.skill === "string") a.skills.add(b.meta.skill);
    if (!b.call || !isCallBlock(b)) continue;
    a.calls.set(b.call.tool, (a.calls.get(b.call.tool) ?? 0) + 1);
    if (b.call.server) a.mcpCalls += 1;
  }
  return a;
}

/** One thing inside a block. */
export interface Child {
  name: string;
  tokens: number;
  /** How many things this row stands for, when Kiro CLI records only their number. */
  count: number;
  server?: string;
  calls?: number;
  loaded?: boolean;
  /** Loaded, but the session never called or loaded it. */
  unused: boolean;
}

/**
 * What is inside a block, or undefined when Kiro CLI does not record it. It records one total for the
 * built-in tool schemas and one for all MCP servers, with no names, and the number of skills in the
 * index. No record says which sections of a skill the agent used, so a section is never "unused".
 */
export function childrenOf(b: Block, did: Activity): Child[] | undefined {
  if (b.id === "mcpTools:mcp") return did.mcpCalls === 0 ? [{ name: "Schemas of all MCP servers", tokens: b.tokens, count: 1, calls: 0, unused: true }] : undefined;
  if (b.id === "skillsIndex:index") {
    const total = typeof b.meta.count === "number" ? b.meta.count : 0;
    if (total <= 0) return undefined;
    const each = b.tokens / total;
    const loaded = [...did.skills].slice(0, total);
    const rest = total - loaded.length;
    const out: Child[] = loaded.map((name) => ({ name, tokens: each, count: 1, loaded: true, unused: false }));
    if (rest > 0) out.push({ name: rest === 1 ? "1 skill not loaded" : `${rest} skills not loaded`, tokens: each * rest, count: rest, loaded: false, unused: true });
    return out;
  }
  return b.parts?.map((p) => {
    const c: Child = { name: p.name, tokens: b.chars > 0 ? (p.chars / b.chars) * b.tokens : 0, count: 1, unused: false };
    if (typeof b.meta.skill === "string") return c;
    if (p.server) c.server = p.server;
    c.calls = did.calls.get(p.server ? `${p.server}::${p.name}` : p.name) ?? 0;
    c.unused = c.calls === 0;
    return c;
  });
}
