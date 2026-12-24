import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import type { Breakdown, Event, EventBody } from "../../src/core/adapter/events.js";
import { BUILTIN } from "../../src/core/manifest/index.js";
import { createLedger, reduce, view, type LedgerState } from "../../src/core/ledger/ledger.js";
import { CATEGORY_IDS } from "../../src/core/types.js";
import { GOLDEN_FIXTURES, ledgerAt } from "../helpers/golden.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fixtureDir } from "../helpers/live-writer.js";

// Generated sessions: random turns with prompts, replies, tool calls, usage values, breakdowns
// (sometimes missing), compactions, reverts and agent restarts. R-10 must hold at every anchor.

type Step =
  | { k: "prompt"; chars: number }
  | { k: "say"; chars: number; op: "Say" | "Reasoning" }
  | { k: "tool"; args: number; out: number; ok: boolean }
  | { k: "usage"; pct: number }
  | { k: "breakdown"; pct: number; size: number; cats: number[] }
  | { k: "compact" }
  | { k: "revert" }
  | { k: "start"; content: number; files: number[]; docs: number[] }
  | { k: "steer"; chars: number };

const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ k: fc.constant("prompt" as const), chars: fc.integer({ min: 0, max: 5000 }) }) },
  { weight: 4, arbitrary: fc.record({ k: fc.constant("say" as const), chars: fc.integer({ min: 0, max: 8000 }), op: fc.constantFrom("Say" as const, "Reasoning" as const) }) },
  { weight: 4, arbitrary: fc.record({ k: fc.constant("tool" as const), args: fc.integer({ min: 2, max: 500 }), out: fc.integer({ min: 0, max: 60000 }), ok: fc.boolean() }) },
  { weight: 4, arbitrary: fc.record({ k: fc.constant("usage" as const), pct: fc.double({ min: 0.01, max: 99, noNaN: true }) }) },
  {
    weight: 2,
    arbitrary: fc.record({
      k: fc.constant("breakdown" as const),
      pct: fc.double({ min: 0.01, max: 99, noNaN: true }),
      size: fc.constantFrom(8_000, 200_000, 1_000_000, 2_000_000),
      cats: fc.array(fc.integer({ min: 0, max: 80000 }), { minLength: CATEGORY_IDS.length, maxLength: CATEGORY_IDS.length }),
    }),
  },
  { weight: 1, arbitrary: fc.record({ k: fc.constant("compact" as const) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant("revert" as const) }) },
  {
    weight: 1,
    arbitrary: fc.record({
      k: fc.constant("start" as const),
      content: fc.integer({ min: 0, max: 50000 }),
      files: fc.array(fc.integer({ min: 0, max: 5000 }), { maxLength: 3 }),
      docs: fc.array(fc.integer({ min: 0, max: 3000 }), { maxLength: 3 }),
    }),
  },
  { weight: 1, arbitrary: fc.record({ k: fc.constant("steer" as const), chars: fc.integer({ min: 0, max: 2000 }) }) },
);

function breakdownOf(s: Extract<Step, { k: "breakdown" }>): Breakdown {
  const categories: Breakdown["categories"] = {};
  CATEGORY_IDS.forEach((c, i) => (categories[c] = { chars: s.cats[i]! }));
  const total = s.cats.reduce((a, b) => a + b, 0);
  return { totalChars: total, sizeTokens: s.size, usagePercentage: s.pct, compacted: false, modelCalls: 1, categories, media: { images: 0, imageBytes: 0, documents: 0, documentBytes: 0 } };
}

/** Turn steps into events; returns the events and the indexes of anchor lines (usage and breakdown). */
function events(steps: Step[]): Event[] {
  const out: Event[] = [];
  let line = 0;
  let offset = 0;
  let call = 0;
  const prompts: string[] = [];
  const push = (body: EventBody, envId = `l${line}`) => {
    out.push({ ...body, pos: { line, offset, length: 10, envId, timestamp: new Date(1_700_000_000_000 + line * 1000).toISOString() } } as Event);
    line += 1;
    offset += 11;
  };
  for (const s of steps) {
    switch (s.k) {
      case "prompt":
        prompts.push(`l${line}`);
        push({ kind: "user", chars: s.chars, opensTurn: true, synthetic: false, images: 0, documents: 0, title: "p" });
        break;
      case "say":
        push({ kind: "assistant", op: s.op, chars: s.chars, title: "a", model: "m" });
        break;
      case "tool": {
        const id = `c${call++}`;
        push({ kind: "tool_call", callId: id, toolName: "read_file", argsChars: s.args, summary: "" });
        push({ kind: "tool_result", callId: id, chars: s.out, success: s.ok, head: s.ok ? "" : "command timed out", images: 0 });
        break;
      }
      case "usage":
        push({ kind: "context_usage", usagePercentage: s.pct });
        break;
      case "breakdown": {
        const b = breakdownOf(s);
        if (b.totalChars === 0) break;
        push({ kind: "usage_summary", credits: null, requests: 1, breakdown: b });
        break;
      }
      case "compact":
        push({ kind: "tombstone", tombstone: "summarization", effectiveFrom: prompts.at(-1) ?? "none" });
        push({ kind: "assistant", op: "Summary", chars: 900, title: "s" });
        break;
      case "revert":
        push({ kind: "tombstone", tombstone: "checkpoint_revert", effectiveFrom: prompts.at(-1) ?? "none" });
        break;
      case "start":
        push({
          kind: "session_start",
          contentChars: s.content,
          steeringDocuments: s.docs.map((c, i) => ({ id: `d${i}`, displayName: `d${i}`, scope: "global", chars: c })),
          steeringFiles: s.files.map((c, i) => ({ name: `f${i}`, uri: `file:///f${i}`, chars: c })),
          learningsChars: 0,
          knowledgeChars: 0,
        });
        break;
      case "steer":
        push({ kind: "steering_inclusion", docs: [{ id: `s${line}`, displayName: "s", scope: "workspace", chars: s.chars }] });
        break;
    }
  }
  return out;
}

function fresh(): LedgerState {
  return createLedger({ manifest: BUILTIN, session: { id: "sess_x", title: "", agent: "a", model: "m", effort: "", workspace: "" } });
}

function checkAnchor(st: LedgerState, ev: Event, atAnchor = true): string[] {
  const v = view(st);
  const errs: string[] = [];
  for (const b of [...v.blocks, ...Object.values(v.children).flat()]) {
    if (b.chars < 0 || b.tokens < 0 || !Number.isFinite(b.tokens)) errs.push(`negative or invalid size on ${b.id}: ${b.chars} ${b.tokens}`);
  }
  if (!v.window.usageKnown || !atAnchor) return errs;
  const inWin = v.blocks.filter((b) => b.inWindow);
  const sum = inWin.reduce((a, b) => a + b.pctOfWindow, 0);
  if (Math.abs(sum - v.window.usagePercentage) > 0.1) errs.push(`pctOfWindow sum ${sum} vs usage ${v.window.usagePercentage} at line ${ev.pos.line}`);
  if (ev.kind === "usage_summary" && ev.breakdown) {
    const b = ev.breakdown;
    const T = (b.usagePercentage! / 100) * b.sizeTokens;
    for (const c of CATEGORY_IDS) {
      const want = (b.categories[c]!.chars / b.totalChars) * T;
      const got = inWin.filter((x) => x.category === c).reduce((a, x) => a + x.tokens, 0);
      if (Math.abs(got - want) > Math.max(1e-6, want * 1e-9)) errs.push(`category ${c}: ${got} vs ${want}`);
      const chars = inWin.filter((x) => x.category === c).reduce((a, x) => a + x.chars, 0);
      if (chars < b.categories[c]!.chars) errs.push(`category ${c} chars ${chars} below reported ${b.categories[c]!.chars}`);
    }
  }
  return errs;
}

describe("R-10 invariants", () => {
  it("AC-09 generated sessions keep pctOfWindow equal to usage at every anchor, within 0.1", async () => {
    await fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 120 }), (steps) => {
        const st = fresh();
        const errs: string[] = [];
        for (const ev of events(steps)) {
          reduce(st, ev);
          if (ev.kind === "context_usage" || (ev.kind === "usage_summary" && ev.breakdown)) errs.push(...checkAnchor(st, ev));
        }
        errs.push(...checkAnchor(st, { kind: "metadata", key: "end", pos: { line: -1, offset: 0, length: 0 } }, false));
        expect(errs).toEqual([]);
      }),
      { numRuns: 400 },
    );
  });

  it("AC-09 percentages stay accurate to 0.1 for any window size (NFR-S2)", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1000, max: 50_000_000 }), fc.double({ min: 0.001, max: 100, noNaN: true }), fc.array(fc.integer({ min: 0, max: 10_000_000 }), { minLength: 14, maxLength: 14 }), (size, pct, cats) => {
        if (cats.reduce((a, b) => a + b, 0) === 0) return true;
        const st = fresh();
        const ev = events([{ k: "breakdown", pct, size, cats }])[0]!;
        reduce(st, ev);
        expect(checkAnchor(st, ev)).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });

  it("AC-09 every fixture holds R-10 after each usage line and breakdown", async () => {
    const errs: string[] = [];
    for (const f of GOLDEN_FIXTURES) {
      const lines = readFileSync(join(fixtureDir(f), "messages.jsonl"), "utf8").split("\n");
      lines.forEach((l, i) => {
        if (!/"contextUsage"|"contextBreakdown"/.test(l)) return;
        const v = ledgerAt(f, { line: i });
        if (!v.window.usageKnown) return;
        const sum = v.blocks.filter((b) => b.inWindow).reduce((a, b) => a + b.pctOfWindow, 0);
        if (Math.abs(sum - v.window.usagePercentage) > 0.1) errs.push(`${f} line ${i}: ${sum} vs ${v.window.usagePercentage}`);
        for (const b of v.blocks) if (b.tokens < 0 || b.chars < 0) errs.push(`${f} line ${i}: negative ${b.id}`);
      });
    }
    expect(errs).toEqual([]);
  });
});
