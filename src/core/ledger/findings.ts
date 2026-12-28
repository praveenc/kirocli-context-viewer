// What to fix (FR-17): rules that point at likely waste in the window. Pure, like moment.ts.
import type { Block } from "../types.js";
import { isCallBlock } from "./consumers.js";
import { childrenOf, type Activity } from "./moment.js";

export interface Finding {
  id: string;
  severity: "high" | "medium" | "low";
  title: string;
  /** Tokens that the finding is about. */
  tokens: number;
  /** Block ids, largest first. */
  blocks: string[];
  why: string;
  fix: string;
}

/** Waste below this is not worth a card. Failed and denied calls always are. */
const MIN_TOKENS = 1000;
const LARGE_OUTPUT = 0.05;
const LARGE_SECTION = 0.25;
const LARGE_UNSPLIT = 0.15;

const RANK = { high: 0, medium: 1, low: 2 };

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/**
 * `now` holds the blocks in the window, and `did` what the session called and loaded so far. Without a
 * breakdown, all always-on content is one unattributed block.
 */
export function findingsOf(now: Block[], did: Activity, used: number, hasBreakdown: boolean): Finding[] {
  if (used <= 0) return [];
  const pct = (tokens: number): string => `${Math.max(1, Math.round((tokens / used) * 100))}%`;
  const out: Finding[] = [];
  const add = (id: string, tokens: number, blocks: Block[], title: string, why: string, fix: string): void => {
    const share = tokens / used;
    const ids = blocks.slice().sort((a, b) => b.tokens - a.tokens).map((b) => b.id);
    out.push({ id, severity: share >= 0.15 ? "high" : share >= 0.05 ? "medium" : "low", title, tokens, blocks: ids, why, fix });
  };
  const sum = (list: Block[]): number => list.reduce((s, b) => s + b.tokens, 0);

  const unsplit = hasBreakdown ? undefined : now.find((b) => b.type === "unattributed");
  if (unsplit && unsplit.tokens >= used * LARGE_UNSPLIT) {
    add("always-on-unsplit", unsplit.tokens, [unsplit], `${pct(unsplit.tokens)} of the used window is always-on content that Kiro CLI did not split`,
      "This session has no context breakdown. Tool schemas, MCP server schemas and the skill index are inside this block, so the viewer cannot check them for waste.",
      "Kiro CLI writes the breakdown when a turn ends. If it is still missing then, check the agent configuration: the number of MCP servers, and how many skills a wildcard adds.");
  }

  const outputs = now.filter((b) => b.call && !isCallBlock(b) && b.status === "ok" && !b.call.limited && !b.call.loads && b.meta.skill === undefined && b.tokens >= Math.max(MIN_TOKENS, used * LARGE_OUTPUT));
  if (outputs.length) {
    const tokens = sum(outputs);
    const [one] = outputs;
    add("large-output", tokens, outputs, outputs.length === 1 ? `One ${one!.call!.tool} result holds ${pct(tokens)} of the used window` : `${outputs.length} tool results hold ${pct(tokens)} of the used window`,
      `${outputs.length === 1 ? "The call has" : "The calls have"} no line range, maximum or filter, so the whole output stays in the window.`,
      "Ask for less: a line range, a maximum number of items, or a filter such as head, grep or jq.");
  }

  for (const b of now) {
    const children = childrenOf(b, did) ?? [];
    const unused = children.filter((c) => c.unused);
    const tokens = unused.reduce((s, c) => s + c.tokens, 0);
    if (typeof b.meta.skill === "string") {
      const big = children.reduce((a, c) => (c.tokens > a.tokens ? c : a), { name: "", tokens: 0 });
      if (big.tokens >= MIN_TOKENS && big.tokens >= b.tokens * LARGE_SECTION) {
        add(`skill-section:${b.id}`, big.tokens, [b], `One section is ${Math.round((big.tokens / b.tokens) * 100)}% of the ${b.meta.skill} skill`,
          `“${big.name}” loads with the skill each time. Kiro CLI does not record if the agent used it.`,
          "If the agent needs it only sometimes, move it to a separate file that the skill points to.");
      }
    } else if (tokens < MIN_TOKENS) continue;
    else if (b.id === "mcpTools:mcp") {
      add("mcp-unused", tokens, [b], "MCP tool schemas that were never called", "The schemas of all MCP servers are sent with every request. No call used one.", "Remove the servers that this agent does not need, or load their tools on demand.");
    } else if (b.id === "skillsIndex:index") {
      const n = unused.reduce((s, c) => s + c.count, 0);
      add("skills-unused", tokens, [b], `${plural(n, "skill")} in the index ${n === 1 ? "was" : "were"} never loaded`, "The name and description of every skill are sent with every request. The size is an estimate: Kiro CLI records only the total.", "Remove the skills that this agent does not need, or shorten their descriptions.");
    } else {
      add(`tools-unused:${b.id}`, tokens, [b], `${plural(unused.length, "loaded tool")} ${unused.length === 1 ? "was" : "were"} never called`, `Loaded on demand, then not used: ${unused.slice(0, 3).map((c) => c.name).join(", ")}${unused.length > 3 ? ` and ${unused.length - 3} more` : ""}.`, "Load only the tools that the task needs.");
    }
  }

  for (const status of ["failed", "denied"] as const) {
    const both = now.filter((b) => b.call && b.status === status);
    const calls = both.filter(isCallBlock);
    if (!calls.length) continue;
    const reasons = new Set(calls.flatMap((b) => (b.call!.reason ? [b.call!.reason] : [])));
    const tools = [...new Set(calls.map((b) => b.call!.tool))];
    const [reason] = reasons;
    add(status, sum(both), both, `${plural(calls.length, "call")} ${status === "failed" ? "failed" : calls.length === 1 ? "was denied" : "were denied"}`,
      `${tools.slice(0, 3).join(", ")}${tools.length > 3 ? ` and ${tools.length - 3} more tools` : ""}.${reasons.size === 1 ? ` Reason: ${reason}.` : ""} The calls and their results stay in the window.`,
      status === "failed" ? "Open the calls and remove the cause, for example a wrong path or a tool that is not loaded." : "Allow the action in the agent's permissions, or tell the agent not to try it.");
  }
  return out.sort((a, b) => RANK[a.severity] - RANK[b.severity] || b.tokens - a.tokens || (a.id < b.id ? -1 : 1));
}
