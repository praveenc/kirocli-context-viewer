import { describe, expect, it } from "vitest";
import type { SessionHeader } from "../../src/core/types.js";
import { EMPTY_BROWSE, browse, shortPath } from "../../src/web/lib/sessions.js";

const NOW = Date.parse("2026-11-10T12:00:00.000Z");
const h = (id: string, p: Partial<SessionHeader>): SessionHeader => ({
  id,
  title: `Title ${id}`,
  agent: "demo-helper",
  model: "claude-opus-5.5",
  effort: "high",
  workspace: "/work/demo",
  live: "idle",
  lastActivity: new Date(NOW - 60_000).toISOString(),
  contextPct: 1,
  credits: { main: 1, delegated: 0, auxiliary: 0, total: 1 },
  subExecutions: [],
  ...p,
});
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const ALL = [
  h("a", { agent: "demo-builder", lastActivity: ago(5 * 86_400_000), credits: { main: 3, delegated: 0, auxiliary: 0, total: 3 } }),
  h("b", { live: "live", lastActivity: ago(10_000) }),
  h("c", { title: "Write meeting notes", workspace: "/home/u/notes/2026", lastActivity: ago(2 * 3_600_000) }),
  h("d", { contextPct: null, credits: null, lastActivity: ago(1000) }),
  h("e", { live: "recent", lastActivity: ago(40 * 86_400_000) }),
];
const ids = (f = {}) => browse(ALL, { ...EMPTY_BROWSE, ...f }, NOW).rows.map((s) => s.id);

describe("session list", () => {
  it("AC-01 lists live sessions first, then the most recent, and hides sessions with no model request", () => {
    expect(ids()).toEqual(["b", "e", "c", "a"]);
    const b = browse(ALL, EMPTY_BROWSE, NOW);
    expect(b.total).toBe(4);
    expect(b.hiddenEmpty).toBe(1);
    expect(ids({ showEmpty: true })).toEqual(["b", "e", "d", "c", "a"]);
  });

  it("AC-01 filters by search words, agent, folder, state and last activity", () => {
    expect(ids({ q: "meeting NOTES" })).toEqual(["c"]);
    expect(ids({ q: "sess-none" })).toEqual([]);
    expect(ids({ agent: "demo-builder" })).toEqual(["a"]);
    expect(ids({ folder: "/home/u/notes/2026" })).toEqual(["c"]);
    expect(ids({ state: "live" })).toEqual(["b"]);
    expect(ids({ since: "24h" })).toEqual(["b", "c"]);
    expect(ids({ since: "7d" })).toEqual(["b", "c", "a"]);
  });

  it("AC-01 counts each facet against the other filters", () => {
    const b = browse(ALL, { ...EMPTY_BROWSE, agent: "demo-helper" }, NOW);
    expect(b.states).toEqual({ all: 3, live: 1, recent: 1, idle: 1 });
    expect(b.agents).toEqual([["demo-helper", 3], ["demo-builder", 1]]);
    expect(b.folders).toEqual([["/work/demo", 2], ["/home/u/notes/2026", 1]]);
  });

  it("AC-01 sorts by a column in both directions", () => {
    expect(ids({ sort: "credits", desc: true })[0]).toBe("a");
    expect(ids({ sort: "updated", desc: false })).toEqual(["e", "a", "c", "b"]);
    expect(ids({ sort: "title", desc: false })).toEqual(["a", "b", "e", "c"]);
  });

  it("shortens a folder to its last two names", () => {
    expect(shortPath("/Users/u/.steno/.kiro-cli/sessions")).toBe("…/.kiro-cli/sessions");
    expect(shortPath("/work/demo")).toBe("/work/demo");
  });
});
