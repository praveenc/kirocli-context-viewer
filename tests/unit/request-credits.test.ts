import { describe, expect, it } from "vitest";
import { decodeLine } from "../../src/core/adapter/kiro3.js";
import type { Event } from "../../src/core/adapter/events.js";
import { BUILTIN } from "../../src/core/manifest/index.js";
import { createLedger, reduce, view } from "../../src/core/ledger/ledger.js";

// Owner request (D-66): credits per model request. kiro-cli writes a cumulative creditSplit right
// before each contextUsage; the rise of `main` between two points is the credits of that request.

let n = 0;
const line = (payload: unknown) => {
  const i = n++;
  const d = decodeLine(JSON.stringify({ id: `l${i}`, timestamp: "2026-11-01T00:00:00.000Z", payload }), { line: i, offset: i * 100, length: 90 });
  if (!d.ok) throw new Error("malformed");
  return d.event as Event;
};
const split = (main: number, delegated = 0) => line({ type: "session_metadata", key: "creditSplit", value: { main, delegated, auxiliary: 0 } });
const usage = (pct: number) => line({ type: "session_metadata", key: "contextUsage", value: { usagePercentage: pct } });
const summary = (credits: number) => line({ type: "usage_summary", requestIds: ["a", "b"], promptTurnSummaries: [{ unit: "credit", usage: credits }] });
const fresh = () => createLedger({ manifest: BUILTIN, session: { id: "sess_x", title: "", agent: "a", model: "m", effort: "", workspace: "" } });

describe("request credits", () => {
  it("AC-12 each model request gets the rise of creditSplit.main since the previous request", () => {
    const st = fresh();
    reduce(st, line({ type: "user", content: "hi" }));
    reduce(st, split(0.25));
    reduce(st, usage(2));
    reduce(st, split(0.4, 0.9));
    reduce(st, usage(3));
    reduce(st, summary(0.4));
    reduce(st, line({ type: "user", content: "again" }));
    reduce(st, split(0.55, 0.9));
    reduce(st, usage(4));
    const v = view(st);
    expect(v.usage.map((u) => u.credits)).toEqual([0.25, 0.15, 0.15]);
    // the requests of turn 1 add up to the turn credits; delegated credits are not counted
    const t1 = v.usage.filter((u) => u.turnIndex === 1).reduce((a, u) => a + (u.credits ?? 0), 0);
    expect(t1).toBeCloseTo(v.turns[0]!.credits!, 6);
  });

  it("AC-12 a request with no creditSplit before it has unknown credits, not 0", () => {
    const st = fresh();
    reduce(st, line({ type: "user", content: "hi" }));
    reduce(st, usage(2));
    reduce(st, split(0.3));
    reduce(st, usage(3));
    expect(view(st).usage.map((u) => u.credits)).toEqual([null, 0.3]);
  });
});

describe("request credits, split after the last request", () => {
  it("AC-12 a creditSplit that no request follows before the turn summary goes to the turn's last request", () => {
    const st = fresh();
    reduce(st, line({ type: "user", content: "hi" }));
    reduce(st, usage(2));
    reduce(st, usage(3));
    reduce(st, split(0.5));
    reduce(st, summary(0.5));
    const v = view(st);
    expect(v.usage.map((u) => u.credits)).toEqual([null, 0.5]);
  });
});
