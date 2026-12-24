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
// createdAt is the launch time. "c" was launched last but written before "b"; "e" has no createdAt.
const ALL = [
  h("a", { agent: "demo-builder", createdAt: ago(6 * 86_400_000), lastActivity: ago(5 * 86_400_000), credits: { main: 3, delegated: 0, auxiliary: 0, total: 3 } }),
  h("b", { live: "live", createdAt: ago(3 * 86_400_000), lastActivity: ago(10_000) }),
  h("c", { title: "Write meeting notes", workspace: "/home/u/notes/2026", createdAt: ago(3 * 3_600_000), lastActivity: ago(2 * 3_600_000) }),
  h("d", { contextPct: null, credits: null, createdAt: ago(2000), lastActivity: ago(1000) }),
  h("e", { live: "recent", lastActivity: ago(40 * 86_400_000) }),
];
const ids = (f = {}) => browse(ALL, { ...EMPTY_BROWSE, ...f }, NOW).rows.map((s) => s.id);

describe("session list", () => {
  it("AC-01 lists the session launched last first, and hides sessions with no model request", () => {
    // A session with no createdAt sorts by its last activity.
    expect(ids()).toEqual(["c", "b", "a", "e"]);
    const b = browse(ALL, EMPTY_BROWSE, NOW);
    expect(b.total).toBe(4);
    expect(b.hiddenEmpty).toBe(1);
    expect(ids({ showEmpty: true })).toEqual(["d", "c", "b", "a", "e"]);
    expect(ids({ sort: "started", desc: false })).toEqual(["e", "a", "b", "c"]);
  });

  it("AC-01 filters by search words, agent, folder, state and last activity", () => {
    expect(ids({ q: "meeting NOTES" })).toEqual(["c"]);
    expect(ids({ q: "sess-none" })).toEqual([]);
    expect(ids({ agent: "demo-builder" })).toEqual(["a"]);
    expect(ids({ folder: "/home/u/notes/2026" })).toEqual(["c"]);
    expect(ids({ state: "live" })).toEqual(["b"]);
    expect(ids({ since: "24h" })).toEqual(["c", "b"]);
    expect(ids({ since: "7d" })).toEqual(["c", "b", "a"]);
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
