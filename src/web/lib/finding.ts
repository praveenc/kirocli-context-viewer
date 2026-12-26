// The finding line: one sentence that names the biggest cost, and one with what else to look at.
// Pure functions over the session data.
import { isBad, isCallBlock, outputNoun } from "../../core/ledger/consumers.js";
import type { Block, Consumer } from "../../core/types.js";
import { fmtShare, fmtTokens } from "./format.js";
import type { SessionData } from "./store.js";

interface Failures {
  calls: number;
  /** Tokens that failed calls and their results still take in the window. */
  tokens: number;
  /** The tool that most of them share, with its count. */
  tool?: string;
  toolCalls: number;
}

export function failuresOf(blocks: Block[]): Failures {
  const byTool = new Map<string, number>();
  const out: Failures = { calls: 0, tokens: 0, toolCalls: 0 };
  for (const b of blocks) {
    if (!b.call || !isBad(b)) continue;
    if (b.inWindow) out.tokens += b.tokens;
    if (!isCallBlock(b)) continue;
    out.calls += 1;
    const n = (byTool.get(b.call.tool) ?? 0) + 1;
    byTool.set(b.call.tool, n);
    if (n > out.toolCalls) {
      out.toolCalls = n;
      out.tool = b.call.tool;
    }
  }
  return out;
}

function nameOf(c: Consumer, top: Block | undefined): string {
  if (c.kind === "skill") return `The ${c.name} skill`;
  if (c.kind === "failures") return `Failed ${c.name.split(",")[0]} calls`;
  if (c.kind === "calls" && top?.call) {
    const noun = isCallBlock(top) ? "tool call" : outputNoun(top.call.tool);
    return c.calls === 1 && top.turnIndex ? `Turn ${top.turnIndex}’s ${noun}` : `Repeated ${top.call.tool} calls on ${top.call.target || "one target"}`;
  }
  return c.name;
}

/** Tokens that load before the first prompt. */
export function startupTokens(d: SessionData): number {
  return d.window.groups["always-on"];
}

export function findingOf(d: SessionData): { headline: string; detail: string } {
  const W = d.window.sizeTokens || 1;
  const used = Math.max(1, d.window.usedTokens);
  const startup = startupTokens(d);
  const top = d.consumers.item.rows.find((r) => r.group !== "always-on" && r.kind !== "blocks" && r.kind !== "unattributed");
  const failures = failuresOf(d.blocks);
  const parts: string[] = [];
  let headline: string;
  if (d.turns.length === 0) {
    headline = startup > 0 ? `Startup alone takes ${fmtShare((startup / W) * 100)} of the window` : "Nothing has been sent yet";
  } else if (top && top.tokens > startup) {
    const plural = top.kind === "failures" || (top.kind === "calls" && top.calls > 1);
    headline = `${nameOf(top, d.byId.get(top.topBlockId))} ${plural ? "are" : "is"} the biggest single cost: ${fmtTokens(top.tokens)} tokens, ${fmtShare((top.tokens / W) * 100)} of the window`;
    if (startup > 0) parts.push(`Startup takes ${fmtTokens(startup)} tokens before you type anything`);
  } else {
    headline = `Startup is the biggest cost: ${fmtShare((startup / used) * 100)} of the context used so far, before your first prompt`;
    if (top && top.tokens > 0) parts.push(`The largest item after that is ${top.name}, ${fmtTokens(top.tokens)} tokens`);
  }
  const repeated = d.consumers.item.rows.find((r) => r !== top && r.kind === "calls" && r.calls > 1);
  if (repeated) parts.push(`${repeated.name} ran ${repeated.calls} times and added ${fmtTokens(repeated.tokens)} tokens`);
  if (failures.calls > 0) parts.push(`${failures.calls} failed or blocked ${failures.calls === 1 ? "call" : "calls"} wasted about ${fmtTokens(failures.tokens)} tokens`);
  return { headline: `${headline}.`, detail: parts.map((p) => `${p}.`).join(" ") };
}
