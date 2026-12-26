// Derivation rules that need no window state: tool names, tool status, model names.
// Ledger contract section 7. Inputs are normalized events, never raw store fields.
import type { BlockStatus } from "../types.js";
import type { Event } from "../adapter/events.js";

type ToolCall = Extract<Event, { kind: "tool_call" }>;
type ToolResult = Extract<Event, { kind: "tool_result" }>;

/** Failure phrases, in order. The first one found in the lower-cased first 600 characters wins. */
const OUTCOMES: readonly (readonly [string, BlockStatus, string])[] = [
  ["the user rejected", "denied", "rejected by the user"],
  ["user denied tool execution", "denied", "rejected by the user"],
  ["blocked by a permission rule", "denied", "permission rule"],
  ["denied by user's permissions", "denied", "permission rule"],
  ["tool use was not permitted", "denied", "not permitted"],
  ["cancelled before it was approved", "cancelled", "cancelled before approval"],
  ["cancelled before it ran", "cancelled", "cancelled before it ran"],
  ["tool use was cancelled by the user", "cancelled", "cancelled by the user"],
  ["tool execution was cancelled by the user", "cancelled", "cancelled by the user"],
  ["[cancelled]", "cancelled", "cancelled"],
  ["has not been loaded yet", "failed", "MCP tool not loaded first"],
  ["command timed out", "failed", "timed out"],
  ["mcp tool error", "failed", "MCP error"],
];

/** Tool label and MCP server of a call (contract section 7). */
export function toolName(call: Pick<ToolCall, "toolName" | "mcpToolId" | "serverName" | "title">): { tool: string; server?: string } {
  const name = call.toolName;
  if (name === "tool_call" && call.mcpToolId && call.mcpToolId.includes("::")) {
    // "tool::x" is Kiro CLI's own namespace for a built-in tool that loads on demand, not a server.
    if (call.mcpToolId.startsWith("tool::")) return { tool: call.mcpToolId.slice(6) };
    return { tool: call.mcpToolId, server: call.mcpToolId.slice(0, call.mcpToolId.indexOf("::")) };
  }
  if (name.startsWith("mcp_") && call.serverName) {
    const t = call.title;
    const x = t && t.startsWith("@") && t.includes("/") ? t.slice(t.indexOf("/") + 1) : name;
    return { tool: `${call.serverName}::${x}`, server: call.serverName };
  }
  return call.serverName ? { tool: name, server: call.serverName } : { tool: name };
}

/** Status a call has before its result arrives: denied by status or policy, else pending. */
export function callStatus(call: Pick<ToolCall, "status" | "policyDenial">): { status: BlockStatus; reason?: string } {
  if (call.policyDenial) {
    const r = `permission rule: ${call.policyDenial.capability} ${call.policyDenial.rule}`.trim();
    return { status: "denied", reason: r };
  }
  if (call.status === "denied") return { status: "denied" };
  return { status: "pending" };
}

/** Status after the result (contract section 7, steps 2 to 4). */
export function resultStatus(pre: BlockStatus, r: Pick<ToolResult, "success" | "softFailure" | "head" | "exitCode">): { status: BlockStatus; reason?: string } {
  if (r.success && !r.softFailure) return { status: "ok" };
  for (const [phrase, status, reason] of OUTCOMES) {
    if (r.head.includes(phrase)) return { status, reason };
  }
  if (pre === "denied") return { status: "denied", reason: "no reason recorded" };
  if (r.softFailure) return { status: "failed", reason: r.softFailure };
  if (r.exitCode !== undefined && r.exitCode !== 0) return { status: "failed", reason: `exit ${r.exitCode}` };
  return { status: "failed" };
}

/** The trigger of a hook, when its name ends with one. Kiro CLI records no trigger field. */
export function hookTrigger(name: string): string | undefined {
  return /(PreToolUse|PostToolUse|AgentSpawn|UserPromptSubmit|Stop)$/i.exec(name)?.[1];
}

/** Calls that are kiro-cli's own bookkeeping, not the agent's: no block, no activity. */
export const IGNORED_TOOLS = new Set(["fetch_cloud_config"]);
