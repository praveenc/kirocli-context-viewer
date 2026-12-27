// The data model behind the dashboard (D-105 to D-109): group totals per request, links between a
// call and its result, request numbers, hashes, hook links and the ranked consumers.
import { join } from "node:path";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decodeLine } from "../../src/core/adapter/kiro3.js";
import { blocksOf, consumersOf } from "../../src/core/ledger/consumers.js";
import { hookTrigger, toolName } from "../../src/core/ledger/derive.js";
import { createLedger, reduce, view, type LedgerView } from "../../src/core/ledger/ledger.js";
import { frameAll, loadSessionDir } from "../../src/core/ledger/load.js";
import { readSessionMeta } from "../../src/core/store/discovery.js";
import { BUILTIN } from "../../src/core/manifest/index.js";
import { nodeFs } from "../../src/core/store/fsport.js";
import type { Block, GroupTokens } from "../../src/core/types.js";
import { GOLDEN_FIXTURES } from "../helpers/golden.js";
import { fixtureDir, removeHome } from "../helpers/live-writer.js";
import { FIRST_TURN_ID, SAMPLE_ID, writeSampleSessions } from "../helpers/sample-session.js";

let home = "";
let dir = "";
let v: LedgerView;
const sessionDir = (id: string) => join(home, "sessions", "0a5a00000000005a", id);

beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), "kcv-model-"));
  writeSampleSessions(home);
  dir = sessionDir(SAMPLE_ID);
  v = view(loadSessionDir(dir, { manifest: BUILTIN }));
});
afterAll(() => removeHome(home));

const sumGroups = (blocks: Block[]): GroupTokens => {
  const g: GroupTokens = { "always-on": 0, "on-demand": 0, conversation: 0, "tool-io": 0, other: 0 };
  for (const b of blocks) if (b.inWindow) g[b.group] += b.tokens;
  return g;
};

describe("group totals per request", () => {
  it("AC-07 at every usage point and breakdown the group totals equal the sum of the blocks", () => {
    const dirs = [...GOLDEN_FIXTURES.map((f) => fixtureDir(f)), dir, sessionDir(FIRST_TURN_ID)];
    let checked = 0;
    for (const d of dirs) {
      const st = createLedger({ manifest: BUILTIN, session: readSessionMeta(d) });
      for (const l of frameAll(nodeFs.readFile(join(d, "messages.jsonl"))!)) {
        const e = decodeLine(l.bytes, { line: l.line, offset: l.offset, length: l.length });
        if (!e.ok) continue;
        reduce(st, e.event);
        const anchor = e.event.kind === "context_usage" || (e.event.kind === "usage_summary" && e.event.breakdown);
        if (!anchor || !st.usage.length) continue;
        const now = view(st);
        const point = now.usage.at(-1)!;
        const want = sumGroups(now.blocks);
        for (const g of Object.keys(want) as (keyof GroupTokens)[]) expect(point.groups[g], `${d} line ${l.line} ${g}`).toBeCloseTo(want[g], 4);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(40);
  });

  it("AC-07 the window carries the group totals of now", () => {
    expect(v.window.groups).toEqual(sumGroups(v.blocks));
  });
});

describe("calls, requests and hashes", () => {
  it("AC-06 a call and its result share one id, and the failure reason is on both", () => {
    const calls = v.blocks.filter((b) => b.call && b.call.id === b.id);
    expect(calls.length).toBeGreaterThan(10);
    for (const c of calls) {
      const pair = v.blocks.filter((b) => b.call?.id === c.id);
      expect(pair).toHaveLength(2);
      expect(pair[0]!.call).toEqual(pair[1]!.call);
      expect(pair[0]!.status).toBe(pair[1]!.status);
    }
    const denied = calls.find((b) => b.status === "denied")!;
    expect(denied.call).toMatchObject({ tool: "execute_bash", target: "rm -rf build", reason: "permission rule" });
    expect(calls.filter((b) => b.status === "failed").every((b) => b.call!.reason === "MCP tool not loaded first")).toBe(true);
  });

  it("AC-06 the tool:: namespace is Kiro CLI's own, not an MCP server", () => {
    expect(toolName({ toolName: "tool_call", mcpToolId: "tool::remote_web_search" })).toEqual({ tool: "remote_web_search" });
    expect(toolName({ toolName: "tool_call", mcpToolId: "docs::search" })).toEqual({ tool: "docs::search", server: "docs" });
  });

  it("AC-12 request numbers run through the session and startup blocks have 0", () => {
    expect(v.blocks.filter((b) => b.group === "always-on" && b.type !== "unattributed" && b.title !== "testing.md").every((b) => b.request === 0)).toBe(true);
    const later = v.blocks.find((b) => b.title === "testing.md")!;
    expect(later.request).toBeGreaterThan(1);
    let last = 0;
    for (const b of v.blocks.filter((x) => x.turnIndex !== undefined)) {
      expect(b.request!).toBeGreaterThanOrEqual(last);
      last = b.request!;
      expect(v.usage[b.request! - 1]!.turnIndex).toBe(b.turnIndex);
    }
  });

  it("AC-06 equal content has an equal hash, and a hash does not show the content", () => {
    const reads = v.blocks.filter((b) => b.call?.target === "src/App.tsx" && b.call.tool === "fs_read" && b.call.id !== b.id);
    expect(reads).toHaveLength(3);
    expect(new Set(reads.map((b) => b.hash)).size).toBe(1);
    expect(new Set(v.blocks.filter((b) => b.hash).map((b) => b.hash)).size).toBeGreaterThan(20);
  });
});

describe("hooks", () => {
  it("AC-06 a hook run is linked to the nearest call of its turn", () => {
    const hooks = v.blocks.filter((b) => b.meta.hook);
    expect(hooks).toHaveLength(2);
    for (const h of hooks) {
      expect(h.meta).toMatchObject({ hook: "eslint-PostToolUse", trigger: "PostToolUse", actionType: "runCommand", hookStatus: "completed" });
      const call = v.blocks.find((b) => b.id === h.meta.causedBy)!;
      expect(call.call!.tool).toBe("fs_write");
      expect(call.turnIndex).toBe(h.turnIndex);
    }
    expect(hookTrigger("audit")).toBeUndefined();
  });

  it("AC-06 a hook that runs before a tool waits for the next call", () => {
    const child = view(loadSessionDir(fixtureDir("f03-subagent"), { manifest: BUILTIN })).children;
    const blocks = Object.values(child).flat();
    const h = blocks.find((b) => b.meta.hook)!;
    expect(blocks.find((b) => b.id === h.meta.causedBy)?.call?.tool).toBe("grep");
  });
});

describe("consumers", () => {
  const row = (mode: "item" | "tool" | "server" | "type", id: string) => v.consumers[mode].rows.find((r) => r.id === id);

  it("AC-21 every mode is sorted by tokens and the totals match the blocks", () => {
    for (const mode of ["item", "tool", "server", "type"] as const) {
      const { rows, total } = v.consumers[mode];
      expect(rows.length).toBe(Math.min(50, total));
      expect(rows.map((r) => r.tokens)).toEqual(rows.map((r) => r.tokens).sort((a, b) => b - a));
      for (const r of rows) {
        const blocks = blocksOf(v.blocks, mode, r.id);
        expect(blocks).toHaveLength(r.blocks);
        expect(blocks.reduce((s, b) => s + b.tokens, 0)).toBeCloseTo(r.tokens, 6);
      }
    }
    const all = v.consumers.item.rows.reduce((s, r) => s + r.tokens, 0);
    expect(all).toBeCloseTo(v.window.usedTokens, 3);
  });

  it("AC-21 repeated failures are one row with the wasted tokens and the reason", () => {
    const r = row("item", "failed:remote_web_search")!;
    expect(r).toMatchObject({ kind: "failures", name: "remote_web_search, failed calls", calls: 3, failedCalls: 3, blocks: 6 });
    expect(r.failedTokens).toBeCloseTo(r.tokens, 6);
    expect(r.hint).toEqual({ level: "warn", text: expect.stringMatching(/^3 calls failed, about \d+ tokens for nothing\. The tool has to be loaded/) as string });
    expect(row("item", "denied:execute_bash")!.hint!.text).toContain("1 call was blocked");
  });

  it("AC-21 repeated reads, the long output, MCP specs and unattributed tokens get a plain hint", () => {
    expect(row("item", "call:fs_read src/App.tsx")!.hint!.text).toBe("Read 3 times, 2 of them with content it already had. Every copy stays in the window.");
    expect(row("item", "call:execute_bash npm test -- --verbose")!.hint).toMatchObject({ level: "warn", text: expect.stringContaining("Pipe it through tail") as string });
    expect(row("item", "specs:mcp")!.hint!.text).toContain("called MCP tools 2 times");
    expect(row("item", "unattributed")!.hint!.text).toContain("Not split");
    expect(row("server", "server:docs-server")).toMatchObject({ calls: 2, failedCalls: 1 });
    expect(row("server", "server:docs-server")!.specTokens).toBeGreaterThan(100);
    expect(row("server", "server:tool")).toBeUndefined();
  });

  it("AC-20 a filter narrows the rows with the same rules", () => {
    const ctx = { sizeTokens: v.window.sizeTokens };
    const turn2 = consumersOf(v.blocks, "item", ctx, Infinity, (b) => b.turnIndex === 2);
    expect(turn2.total).toBe(3);
    expect(consumersOf(v.blocks, "item", ctx, 2, (b) => b.turnIndex === 2)).toEqual({ total: 3, rows: turn2.rows.slice(0, 2) });
    expect(turn2.rows.map((r) => r.id).sort()).toEqual(["blocks:assistant.response", "blocks:user.prompt", "failed:remote_web_search"]);
  });
});
