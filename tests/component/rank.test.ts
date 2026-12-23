// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Block } from "../../src/core/types.js";
import { rank } from "../../src/web/lib/rank.js";

function blk(id: string, type: string, tokens: number, extra: Partial<Block> = {}): Block {
  return {
    id,
    type,
    group: "tool-io",
    category: "toolIO",
    title: id,
    chars: tokens * 4,
    tokens,
    pctOfWindow: tokens / 100,
    pctOfUsed: tokens / 50,
    provenance: { chars: "derived", tokens: "estimated" },
    inWindow: true,
    scope: "main",
    meta: {},
    ...extra,
  } as Block;
}

describe("rank", () => {
  const blocks = [
    blk("b", "tool.call", 10, { meta: { tool: "x" } }),
    blk("a", "tool.result", 10, { meta: { tool: "x" } }),
    blk("c", "tool.call", 30, { meta: { tool: "docs::y", server: "docs" } }),
    blk("d", "tool.result", 99, { inWindow: false, meta: { tool: "x" } }),
    blk("e", "tool.result", 99, { scope: { subExecutionId: "s", agent: "z" }, meta: { tool: "x" } }),
    blk("f", "skill.body", 5, { meta: { tool: "disclose_context", skill: "notes" } }),
    blk("g", "steering.global", 7, { title: "g.md", provenance: { chars: "derived", tokens: "derived" } }),
  ];

  it("orders blocks by tokens, then id, and skips evicted and sub-agent blocks", () => {
    expect(rank(blocks, "block", 20).map((r) => r.key)).toEqual(["c", "a", "b", "g", "f"]);
  });
  it("groups by tool, server, skill and steering file", () => {
    expect(rank(blocks, "tool").map((r) => [r.name, r.tokens])).toEqual([["docs::y", 30], ["x", 20]]);
    expect(rank(blocks, "server").map((r) => r.name)).toEqual(["docs"]);
    expect(rank(blocks, "skill").map((r) => r.name)).toEqual(["notes"]);
    const st = rank(blocks, "steering");
    expect(st.map((r) => r.name)).toEqual(["g.md"]);
    expect(st[0]!.provenance).toBe("derived");
  });
  it("sums per type and limits the rows", () => {
    const t = rank(blocks, "type", 2);
    expect(t.map((r) => [r.key, r.tokens])).toEqual([["tool.call", 40], ["tool.result", 10]]);
  });
});
