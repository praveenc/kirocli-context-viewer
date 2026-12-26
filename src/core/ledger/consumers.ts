// The ranked list: which consumer a block belongs to, the totals per consumer and a plain fix hint.
// Pure and free of Node modules: the server uses it for the precomputed totals of the whole window,
// and the UI uses the same functions when a filter is on.
import { weakestProvenance } from "../provenance.js";
import type { Block, Consumer, ConsumerKind, ConsumerMode, ConsumerTotals, Hint } from "../types.js";

/** Statuses of a call that gave nothing useful back. */
const BAD_STATUS: Record<string, string> = { failed: "failed calls", denied: "blocked calls", cancelled: "cancelled calls" };

/** Rows per mode that the server sends. The UI computes the rest when the user asks for all. */
const TOP_ROWS = 50;

/** The calls that Kiro CLI's own tools make, as one row of the MCP server view. */
const BUILTIN_TOOLS = "builtin";

interface Key {
  id: string;
  kind: ConsumerKind;
  name: string;
}

const PLURAL: Record<string, string> = {
  "user.prompt": "Your prompts",
  "user.synthetic": "Synthetic user messages",
  "assistant.reasoning": "Reasoning",
  "assistant.response": "Assistant responses",
  "compaction.summary": "Compaction summaries",
};

const INDEX_NAME: Record<string, string> = { "skillsIndex:index": "Skills index", "agentsIndex:index": "Agents index", "powersIndex:index": "Powers index" };

export function isBad(b: Block): boolean {
  return b.status !== undefined && b.status in BAD_STATUS;
}

/** True for the block of the call itself, false for its result. */
export function isCallBlock(b: Block): boolean {
  return b.call !== undefined && b.call.id === b.id;
}

/** The one MCP server whose tools a call loaded, if there is exactly one. */
function loadedServer(b: Block): string | undefined {
  const servers = new Set((b.call?.loads ?? []).map((t) => t.slice(0, t.indexOf("::"))));
  const [s] = servers;
  return servers.size === 1 && s !== "tool" ? s : undefined;
}

/** The component a block belongs to: something with a content of its own, not one call or message. */
export function componentKey(b: Block): Key | undefined {
  if (b.type === "unattributed") return { id: "unattributed", kind: "unattributed", name: b.id === "unattributed:always-on" ? b.title : "Unattributed" };
  if (b.id.startsWith("steering:")) return { id: b.id, kind: "steering", name: b.title };
  if (b.id === "kiroInstructions:system") return { id: "system", kind: "system", name: "System instructions" };
  if (b.id === "toolSpecs:builtin") return { id: "specs:builtin", kind: "specs", name: "Built-in tool specs" };
  if (b.id === "mcpTools:mcp") return { id: "specs:mcp", kind: "specs", name: "MCP tool specs, all servers" };
  if (b.id in INDEX_NAME) return { id: `index:${b.category}`, kind: "index", name: INDEX_NAME[b.id]! };
  if (b.id === "memory:memory") return { id: "memory", kind: "memory", name: "Memory" };
  if (b.id === "workspace:workspace") return { id: "workspace", kind: "workspace", name: "Workspace context" };
  const skill = b.meta.skill ?? b.call?.skill;
  if (typeof skill === "string") return { id: `skill:${skill}`, kind: "skill", name: skill };
  if (typeof b.meta.hook === "string") return { id: `hook:${b.meta.hook}`, kind: "hook", name: b.meta.hook };
  return undefined;
}

/** The consumer of a block in one mode, or undefined when the mode does not show the block. */
export function consumerKey(b: Block, mode: ConsumerMode): Key | undefined {
  if (mode === "type") return { id: b.type, kind: "type", name: b.type };
  if (mode === "tool") return b.call ? { id: b.call.tool, kind: "tool", name: b.call.tool } : undefined;
  if (mode === "server") {
    const server = b.call?.server ?? loadedServer(b);
    if (server) return { id: `server:${server}`, kind: "server", name: server };
    if (b.call || b.id === "toolSpecs:builtin") return { id: BUILTIN_TOOLS, kind: "calls", name: "Built-in tools" };
    return b.id === "mcpTools:mcp" ? componentKey(b) : undefined;
  }
  const c = componentKey(b);
  if (c) return c;
  if (b.call) {
    const { tool, target } = b.call;
    if (isBad(b)) return { id: `${b.status}:${tool}`, kind: "failures", name: `${tool}, ${BAD_STATUS[b.status!]}` };
    return { id: `call:${tool} ${target}`, kind: "calls", name: `${tool} ${target}`.trim() };
  }
  if (typeof b.meta.subExecutionId === "string") return { id: `sub:${b.meta.agent}`, kind: "subagent", name: `Sub-agent ${b.meta.agent}` };
  return { id: `blocks:${b.type}`, kind: "blocks", name: PLURAL[b.type] ?? b.type };
}

const SHELL = /^(execute_bash|execute_cmd|shell|bash|run_command)$/;
const READ = /^(fs_read|read_file|read|read_files|cat)$/;

/** What kind of output a call gives, in plain words. */
export function outputNoun(tool: string): "command output" | "file read" | "tool result" {
  return SHELL.test(tool) ? "command output" : READ.test(tool) ? "file read" : "tool result";
}

function about(n: number): string {
  return n >= 1000 ? `about ${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : `about ${Math.round(n)}`;
}

const times = (n: number): string => (n === 1 ? "once" : `${n} times`);

/** A row while it adds up. The collections exist only for rows that need them: most rows do not. */
interface Row extends Consumer {
  top: Block;
  /** Failed calls per status. */
  bad?: Map<string, number>;
  reasons?: Set<string>;
  results: number;
  hash?: string;
  /** Results with a content that an earlier result of the row had. */
  repeats: number;
  hashes?: Set<string>;
}

const add = <T>(set: Set<T> | undefined, v: T): Set<T> => (set ?? new Set<T>()).add(v);

const REASON_TIP: Record<string, string> = {
  "MCP tool not loaded first": "The tool has to be loaded before the agent can call it.",
  "rejected by the user": "You rejected them at the approval prompt.",
};

function failureHint(r: Row): Hint {
  const n = r.failedCalls;
  const bad = r.bad ?? new Map<string, number>();
  const reasons = r.reasons ?? new Set<string>();
  const [only] = bad.keys();
  const verb = bad.size > 1 ? "failed or were stopped" : `${n === 1 ? "was" : "were"} ${only === "denied" ? "blocked" : "cancelled"}`;
  const [reason] = reasons;
  const tip = reasons.size !== 1 ? "" : (REASON_TIP[reason!] ?? (reason!.startsWith("permission rule") ? "Your permission settings stopped them." : `Reason: ${reason}.`));
  const what = `${n} ${n === 1 ? "call" : "calls"} ${bad.size === 1 && only === "failed" ? "failed" : verb}`;
  return { level: "warn", text: `${what}, ${about(r.failedTokens)} tokens for nothing.${tip ? ` ${n === 1 ? tip.replace("rejected them", "rejected it").replace("stopped them", "stopped it") : tip}` : ""}` };
}

function hintFor(r: Row, sizeTokens: number, mcpCalls: number): Hint | undefined {
  if (r.mode === "type") return undefined;
  if (r.failedCalls > 0) return failureHint(r);
  const b = r.top;
  const noun = b.call && !isCallBlock(b) ? outputNoun(b.call.tool) : undefined;
  if (noun && sizeTokens > 0 && b.tokens > sizeTokens * 0.1) {
    const fix = noun === "command output" ? "Pipe it through tail or a filter." : noun === "file read" ? "Ask for the lines you need." : "Ask for less of it.";
    return { level: "warn", text: `One result is ${Math.round((b.tokens / sizeTokens) * 100)}% of the window. ${fix}` };
  }
  if (r.kind === "calls" && r.mode === "item" && r.results > 1) {
    const same = r.repeats;
    const verb = noun === "file read" ? "Read" : "Called";
    return { level: "info", text: `${verb} ${times(r.results)}${same > 0 ? `, ${same} of them with content it already had` : ""}. Every copy stays in the window.` };
  }
  if (r.id === "specs:mcp") {
    const advice = mcpCalls <= 2 ? " Turn off the servers this agent does not need." : "";
    return { level: "info", text: `Sent with every request. This session called MCP tools ${mcpCalls === 0 ? "never" : times(mcpCalls)}.${advice}` };
  }
  if (r.kind === "hook") return { level: "info", text: `Ran ${times(r.blocks)}. Kiro CLI does not record how much text a hook adds.` };
  if (r.kind === "skill" && r.results > 1) return { level: "info", text: `Loaded ${times(r.results)}. Every copy stays in the window.` };
  if (r.kind === "unattributed") return { level: "info", text: "Not split into items. Open it to see why." };
  if (r.kind === "steering" && b.group === "always-on" && r.tokens > 1500) return { level: "info", text: "Sent with every request. It could load on demand instead." };
  return undefined;
}

interface ConsumerContext {
  sizeTokens: number;
}

/** In-window main blocks: the only ones that take space in the window. */
const counts = (b: Block): boolean => b.inWindow && b.scope === "main";

/**
 * The consumers of one mode, largest first, and how many there are. `keep` narrows the blocks, for a
 * filter. Only the first `limit` rows are finished: a large session has tens of thousands of rows.
 */
export function consumersOf(blocks: Block[], mode: ConsumerMode, ctx: ConsumerContext, limit = Infinity, keep?: (b: Block) => boolean): { total: number; rows: Consumer[] } {
  const map = new Map<string, Row>();
  let mcpCalls = 0;
  for (const b of blocks) {
    if (!counts(b)) continue;
    if (b.call?.server && isCallBlock(b)) mcpCalls += 1;
    if (keep && !keep(b)) continue;
    const k = consumerKey(b, mode);
    if (!k) continue;
    let r = map.get(k.id);
    if (!r) {
      r = {
        id: k.id, mode, kind: k.kind, name: k.name, group: b.group, tokens: 0, pctOfWindow: 0, provenance: b.provenance.tokens, blocks: 0, calls: 0, failedCalls: 0, failedTokens: 0, topBlockId: b.id,
        top: b, results: 0, repeats: 0,
      };
      if (k.kind === "server") r.specTokens = null;
      map.set(k.id, r);
    } else {
      if (r.provenance !== b.provenance.tokens) r.provenance = weakestProvenance([r.provenance, b.provenance.tokens]);
      if (r.kind === "unattributed" && r.name !== k.name) r.name = "Unattributed";
    }
    r.tokens += b.tokens;
    r.blocks += 1;
    if (b.tokens > r.top.tokens) r.top = b;
    if (r.kind === "server" && !b.call?.server) r.specTokens = (r.specTokens ?? 0) + (isCallBlock(b) ? 0 : b.tokens);
    // A call that loads the specs of a server is not a call of that server.
    if (!b.call || (r.kind === "server" && !b.call.server)) continue;
    const call = isCallBlock(b);
    if (call) r.calls += 1;
    else {
      r.results += 1;
      // The first hash waits outside a set, because most rows have one result.
      if (b.hash) {
        if (r.hash === undefined) r.hash = b.hash;
        else if (b.hash === r.hash || r.hashes?.has(b.hash)) r.repeats += 1;
        else r.hashes = add(r.hashes, b.hash);
      }
    }
    if (isBad(b)) {
      r.failedTokens += b.tokens;
      if (b.call.reason) r.reasons = add(r.reasons, b.call.reason);
      if (call) {
        r.failedCalls += 1;
        r.bad ??= new Map();
        r.bad.set(b.status!, (r.bad.get(b.status!) ?? 0) + 1);
      }
    }
  }
  const all = [...map.values()].sort((a, b) => b.tokens - a.tokens || (a.id < b.id ? -1 : 1));
  const rows = all.slice(0, limit).map((r) => {
    const hint = hintFor(r, ctx.sizeTokens, mcpCalls);
    const { top, bad: _bad, reasons: _reasons, results: _results, repeats: _repeats, hash: _hash, hashes: _hashes, ...c } = r;
    const out: Consumer = { ...c, group: top.group, topBlockId: top.id, pctOfWindow: ctx.sizeTokens > 0 ? (r.tokens / ctx.sizeTokens) * 100 : 0 };
    if (hint) out.hint = hint;
    return out;
  });
  return { total: all.length, rows };
}

/** The blocks of one consumer, in window order, evicted ones too when `all` is set. */
export function blocksOf(blocks: Block[], mode: ConsumerMode, id: string, all = false): Block[] {
  return blocks.filter((b) => (all ? b.scope === "main" : counts(b)) && consumerKey(b, mode)?.id === id);
}

export function consumerTotals(blocks: Block[], ctx: ConsumerContext): ConsumerTotals {
  const of = (mode: ConsumerMode) => consumersOf(blocks, mode, ctx, TOP_ROWS);
  return { item: of("item"), tool: of("tool"), server: of("server"), type: of("type") };
}
