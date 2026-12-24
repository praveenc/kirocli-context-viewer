import { describe, expect, it } from "vitest";
import { decodeLine } from "../../src/core/adapter/kiro3.js";
import type { Event } from "../../src/core/adapter/events.js";
import { BUILTIN } from "../../src/core/manifest/index.js";
import { createLedger, reduce, view } from "../../src/core/ledger/ledger.js";

// Review note: a contextBreakdown without window.usagePercentage was read as 0 percent used.

const line = (payload: unknown, i: number) => {
  const d = decodeLine(JSON.stringify({ id: `l${i}`, timestamp: "2026-11-01T00:00:00.000Z", payload }), { line: i, offset: i * 100, length: 90 });
  if (!d.ok) throw new Error("malformed");
  return d.event as Event;
};
const breakdown = (window: Record<string, number>) => ({
  type: "usage_summary",
  requestIds: ["r1"],
  promptTurnSummaries: [],
  contextBreakdown: { schema: 1, totalChars: 30000, window, categories: { toolSpecs: { chars: 20000 }, history: { chars: 10000 } } },
});
const fresh = () => createLedger({ manifest: BUILTIN, session: { id: "sess_x", title: "", agent: "a", model: "m", effort: "", workspace: "" } });

describe("breakdown drift", () => {
  it("AC-05 a breakdown with no usage percentage counts a missing field and is not read as 0 percent", () => {
    const ev = line(breakdown({ sizeTokens: 1_000_000 }), 0);
    expect(ev.missing).toEqual(["usage_summary.contextBreakdown.window.usagePercentage"]);
    const st = fresh();
    reduce(st, line({ type: "user", content: "hi" }, 0));
    reduce(st, line({ type: "session_metadata", key: "contextUsage", value: { usagePercentage: 1.5 } }, 1));
    reduce(st, line(breakdown({ sizeTokens: 1_000_000 }), 2));
    const v = view(st);
    expect(v.window.usagePercentage).toBe(1.5);
    expect(v.window.hasBreakdown).toBe(true);
    expect(v.diagnostics.missingFields["usage_summary.contextBreakdown.window.usagePercentage"]).toBe(1);
  });

  it("AC-05 with no usage value at all, the breakdown does not anchor and the window stays estimated", () => {
    const st = fresh();
    reduce(st, line({ type: "user", content: "hi" }, 0));
    reduce(st, line(breakdown({ sizeTokens: 1_000_000 }), 1));
    const v = view(st);
    expect(v.window.usageKnown).toBe(false);
    expect(v.window.hasBreakdown).toBe(false);
    expect(v.window.usagePercentage).toBeGreaterThan(0);
  });
});
