// Ranking helpers for the largest-consumers panel (FR-7). Pure functions, no DOM, no store.
import type { Block, Provenance } from "../../core/types.js";

export type RankKind = "block" | "type" | "tool" | "server" | "skill" | "steering";

export const RANK_KINDS: { kind: RankKind; label: string }[] = [
  { kind: "block", label: "Block" },
  { kind: "type", label: "Type" },
  { kind: "tool", label: "Tool" },
  { kind: "server", label: "MCP server" },
  { kind: "skill", label: "Skill" },
  { kind: "steering", label: "Steering file" },
];

export interface RankRow {
  /** Block id, type id or the grouped name. Unique within one ranking. */
  key: string;
  /** What the row shows: block title, type id, tool, server, skill or file title. */
  name: string;
  /** Set when every member has one block type, so the UI can show a type badge. */
  type?: string;
  tokens: number;
  pct: number;
  chars: number;
  count: number;
  provenance: Provenance;
}

const STEERING_TYPES = new Set(["steering.global", "steering.workspace", "resource.agent_file"]);

/** In-window blocks of the main session: the only blocks that take space in the window. */
export function consumers(blocks: Block[]): Block[] {
  return blocks.filter((b) => b.inWindow && b.scope === "main");
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v !== "" ? v : undefined;
}

/** The group name of a block for one kind, or undefined when the block does not belong to it. */
export function groupKey(b: Block, kind: RankKind): string | undefined {
  switch (kind) {
    case "block":
      return b.id;
    case "type":
      return b.type;
    case "tool":
      return b.type === "tool.call" || b.type === "tool.result" ? str(b.meta.tool) : undefined;
    case "server":
      return str(b.meta.server);
    case "skill":
      return b.type === "skill.body" ? str(b.meta.skill) : undefined;
    case "steering":
      return STEERING_TYPES.has(b.type) ? b.title : undefined;
  }
}

/** Provenance of a sum: the weakest member decides. */
export function sumProvenance(blocks: Block[]): Provenance {
  if (blocks.every((b) => b.provenance.tokens === "reported")) return "reported";
  if (blocks.every((b) => b.provenance.tokens !== "estimated")) return "derived";
  return "estimated";
}

/** Tokens descending, then the tie key ascending (plain code-unit order), then the key. */
export function compareRows(a: RankRow & { tie: string }, b: RankRow & { tie: string }): number {
  if (a.tokens !== b.tokens) return b.tokens - a.tokens;
  if (a.tie !== b.tie) return a.tie < b.tie ? -1 : 1;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

/**
 * Group the in-window main blocks and sort the groups. A block row ties on the block id,
 * because titles are not unique; every other row ties on its name.
 */
export function rank(blocks: Block[], kind: RankKind, limit = 5): RankRow[] {
  const groups = new Map<string, Block[]>();
  for (const b of consumers(blocks)) {
    const k = groupKey(b, kind);
    if (k === undefined) continue;
    const g = groups.get(k);
    if (g) g.push(b);
    else groups.set(k, [b]);
  }
  const rows: (RankRow & { tie: string })[] = [];
  for (const [key, members] of groups) {
    const types = new Set(members.map((m) => m.type));
    const name = kind === "block" ? members[0]!.title : key;
    rows.push({
      key,
      name,
      type: types.size === 1 ? members[0]!.type : undefined,
      tokens: members.reduce((s, m) => s + m.tokens, 0),
      pct: members.reduce((s, m) => s + m.pctOfWindow, 0),
      chars: members.reduce((s, m) => s + m.chars, 0),
      count: members.length,
      provenance: sumProvenance(members),
      tie: kind === "block" ? key : name,
    });
  }
  rows.sort(compareRows);
  return rows.slice(0, limit).map(({ tie: _tie, ...r }) => r);
}
