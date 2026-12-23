import { describe, expect, it } from "vitest";
import { GOLDEN_FIXTURES, diffBlocks, diffItems, diffWindow, golden, ledgerAt, sessionMetaOf } from "../helpers/golden.js";

const ALWAYS_ON_SPLIT = ["f01-single-turn", "f02-tools", "f03-subagent", "f08-switch"];

describe("golden ledger", () => {
  describe("AC-06 turns, pairing, MCP names, skill loads and tool status", () => {
    for (const f of GOLDEN_FIXTURES) {
      it(`AC-06 ${f}: block structure at every checkpoint`, () => {
        const g = golden(f);
        const diffs: string[] = [];
        for (const c of g.checkpoints) {
          const v = ledgerAt(f, c.after);
          diffs.push(...diffBlocks(v.blocks, c.blocks, "structure").map((d) => `${JSON.stringify(c.after)} ${d}`));
        }
        expect(diffs).toEqual([]);
      });
      it(`AC-06 ${f}: activity feed`, () => {
        const g = golden(f);
        expect(diffItems("activity", ledgerAt(f, "end").activity, g.activity)).toEqual([]);
      });
    }
  });

  describe("AC-07 R-1, R-2 and R-3 tokens and percentages", () => {
    for (const f of GOLDEN_FIXTURES) {
      it(`AC-07 ${f}: window and block numbers at every checkpoint`, () => {
        const g = golden(f);
        const diffs: string[] = [];
        for (const c of g.checkpoints) {
          const v = ledgerAt(f, c.after);
          diffs.push(...diffWindow(v, c.window).map((d) => `${JSON.stringify(c.after)} ${d}`));
          diffs.push(...diffBlocks(v.blocks, c.blocks, "numbers").map((d) => `${JSON.stringify(c.after)} ${d}`));
        }
        expect(diffs).toEqual([]);
      });
    }
  });

  describe("AC-08 R-4 always-on split", () => {
    for (const f of ALWAYS_ON_SPLIT) {
      it(`AC-08 ${f}: always-on blocks match after session_start`, () => {
        const g = golden(f);
        const end = g.checkpoints.find((c) => c.after === "end")!;
        const want = end.blocks.filter((b) => b.group === "always-on");
        const got = ledgerAt(f, "end").blocks.filter((b) => b.group === "always-on");
        expect(want.length).toBeGreaterThan(0);
        expect([...diffBlocks(got, want, "structure"), ...diffBlocks(got, want, "numbers")]).toEqual([]);
        expect(got.find((b) => b.id === "kiroInstructions:system")?.provenance.chars).toBe("derived");
      });
    }
  });

  describe("AC-10 compaction and revert", () => {
    for (const f of ["f04-compaction", "f05-revert"]) {
      it(`AC-10 ${f}: eviction, epoch and placeholder at every checkpoint`, () => {
        const g = golden(f);
        const diffs: string[] = [];
        for (const c of g.checkpoints) {
          const v = ledgerAt(f, c.after);
          diffs.push(...diffWindow(v, c.window), ...diffBlocks(v.blocks, c.blocks, "structure"), ...diffBlocks(v.blocks, c.blocks, "numbers"));
        }
        expect(diffs).toEqual([]);
      });
    }
    it("AC-10 f04-compaction: the placeholder 20 is unknown and appears on the timeline as a placeholder", () => {
      const v = ledgerAt("f04-compaction", "end");
      const ph = v.usage.filter((u) => u.placeholder);
      expect(ph).toHaveLength(1);
      expect(ph[0]!.usagePercentage).toBeNull();
      const atPlaceholder = ledgerAt("f04-compaction", { line: ph[0]!.line });
      expect(atPlaceholder.window.usageKnown).toBe(false);
      expect(atPlaceholder.window.epoch).toBe(1);
    });
  });

  describe("AC-11 sub-agent ledgers", () => {
    it("AC-11 f03-subagent: each child has its own ledger and the parent counts only the exchange", () => {
      const g = golden("f03-subagent");
      const v = ledgerAt("f03-subagent", "end");
      const diffs: string[] = [];
      for (const [id, s] of Object.entries(g.subLedgers)) {
        diffs.push(...diffBlocks(v.children[id] ?? [], s.blocks, "structure"), ...diffBlocks(v.children[id] ?? [], s.blocks, "numbers"));
      }
      expect(diffs).toEqual([]);
      expect(Object.keys(v.children).sort()).toEqual(Object.keys(g.subLedgers).sort());
      for (const b of v.blocks) expect(b.scope).toBe("main");
      const exchange = v.blocks.filter((b) => b.type === "subagent.exchange");
      expect(exchange).toHaveLength(4);
      for (const blocks of Object.values(v.children)) for (const b of blocks) expect(b.pctOfWindow).toBe(0);
      const sum = v.subLedgers.find((s) => s.agent === "demo-searcher")!;
      expect(sum.model).toBe("claude-sonnet-5.5");
      expect(sum.parentBlockId).toBe(exchange[0]!.id);
    });
  });

  describe("AC-12 credits, model, effort, requests and switch markers", () => {
    for (const f of GOLDEN_FIXTURES) {
      it(`AC-12 ${f}: turns, credits, markers and session header`, () => {
        const g = golden(f);
        const v = ledgerAt(f, "end");
        const meta = sessionMetaOf(f);
        expect({ model: meta.model, effort: meta.effort, agent: meta.agent }).toEqual(g.session);
        expect([
          ...diffItems("turns", v.turns, g.turns),
          ...diffItems("markers", v.markers, g.markers),
          ...diffItems("credits", v.credits ? [v.credits] : [], g.credits ? [g.credits] : []),
        ]).toEqual([]);
      });
    }
  });

  describe("AC-05 drift is counted and visible", () => {
    it("AC-05 f07-drift: diagnostics match and unknown events are visible blocks", () => {
      const g = golden("f07-drift");
      const v = ledgerAt("f07-drift", "end");
      expect({
        malformedLines: v.diagnostics.malformedLines,
        unknownTypes: v.diagnostics.unknownTypes,
        missingFields: v.diagnostics.missingFields,
      }).toEqual(g.diagnostics);
      expect(v.blocks.filter((b) => b.type === "unknown" && b.inWindow).length).toBe(4);
    });
  });
});
