// The window at any request, what is inside a block, and the findings (D-131 to D-134).
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Clock, Trace, sessionJson, type Json } from "../../fixtures/defs/lib.js";
import { decodeLine } from "../../src/core/adapter/kiro3.js";
import { findingsOf, type Finding } from "../../src/core/ledger/findings.js";
import { view, type LedgerView } from "../../src/core/ledger/ledger.js";
import { loadSessionDir } from "../../src/core/ledger/load.js";
import { activityOf, blocksAt, childrenOf, seenAt, stepsOf, type Child, type Step } from "../../src/core/ledger/moment.js";
import { aspectOf } from "../../src/core/manifest/aspect.js";
import { BUILTIN, tryManifest } from "../../src/core/manifest/index.js";
import { findSession } from "../../src/core/store/discovery.js";
import { nodeFs } from "../../src/core/store/fsport.js";
import type { Block } from "../../src/core/types.js";
import { addParts, skillSections } from "../../src/server/parts.js";
import { GOLDEN_FIXTURES } from "../helpers/golden.js";
import { fixtureDir, removeHome } from "../helpers/live-writer.js";
import { FIRST_TURN_ID, SAMPLE_ID, writeSampleSessions } from "../helpers/sample-session.js";

let home = "";
let v: LedgerView;
let steps: Step[];
const sum = (xs: Iterable<number>): number => [...xs].reduce((a, b) => a + b, 0);
const stepsFor = (x: LedgerView): Step[] => stepsOf(x.usage, x.window, x.blocks, BUILTIN.byId);

beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), "kcv-moment-"));
  writeSampleSessions(home);
  v = view(loadSessionDir(join(home, "sessions", "0a5a00000000005a", SAMPLE_ID), { manifest: BUILTIN }));
  addParts(v.blocks, findSession(home, SAMPLE_ID, { fs: nodeFs })!, nodeFs, new Map());
  steps = stepsFor(v);
});
afterAll(() => removeHome(home));

describe("tokens per block type", () => {
  it("AC-07 each usage point adds up to the tokens in the window, by type and by group", () => {
    for (const d of [...GOLDEN_FIXTURES.map((f) => fixtureDir(f)), join(home, "sessions", "0a5a00000000005a", FIRST_TURN_ID)]) {
      const x = view(loadSessionDir(d, { manifest: BUILTIN }));
      x.usage.forEach((u, i) => {
        expect(u.request).toBe(i + 1);
        expect(sum(Object.values(u.byType)), `${d} request ${u.request}`).toBeCloseTo(u.used, 4);
        expect(sum(Object.values(u.groups))).toBeCloseTo(u.used, 4);
      });
    }
  });

  it("AC-08 the startup split also applies to the requests before the first breakdown", () => {
    const [first] = v.usage;
    expect(first!.byType["system.instructions"]).toBeGreaterThan(3000);
    expect(first!.byType["tools.builtin_specs"]).toBeGreaterThan(6000);
    expect(first!.byType["steering.global"]).toBeGreaterThan(0);
    // Only the part of the steering that no file explains stays unattributed.
    expect(first!.byType.unattributed ?? 0).toBeLessThan(400);
  });

  it("AC-12 a turn carries the first line of its prompt", () => {
    expect(v.turns.map((t) => t.prompt).slice(0, 2)).toEqual(["Add a dark mode toggle to the settings page.", "Check how other apps do it."]);
  });
});

describe("steps and replay", () => {
  it("AC-07 a step holds what its request added, split by type", () => {
    expect(steps[0]).toMatchObject({ request: 0, turn: 0 });
    expect(steps.at(-1)!.used).toBeCloseTo(v.window.usedTokens, 3);
    for (const [i, s] of steps.entries()) {
      if (i > 0) expect(s.added).toBeCloseTo(Math.max(0, s.used - steps[i - 1]!.used), 6);
      if (s.added > 0) expect(sum(Object.values(s.addedBy))).toBeCloseTo(s.added, 4);
    }
    const jump = steps.slice(1).reduce((a, s) => (s.added > a.added ? s : a));
    expect(Object.entries(jump.addedBy).sort((a, b) => b[1] - a[1])[0]![0]).toBe("tool.result");
  });

  it("AC-07 at every request the blocks add up to the figure of that request", () => {
    for (const s of steps) {
      const now = blocksAt(v.blocks, s, s === steps.at(-1));
      expect(sum(now.map((b) => b.tokens)), `request ${s.request}`).toBeCloseTo(s.used, 0);
      expect(now.every((b) => (b.request ?? 0) <= s.request)).toBe(true);
    }
  });

  it("AC-10 the last step is the window at every line, also right after a compaction", () => {
    for (const f of GOLDEN_FIXTURES) {
      const lines = readFileSync(join(fixtureDir(f), "messages.jsonl"), "utf8").trim().split("\n").length;
      for (let l = 1; l <= lines; l++) {
        const x = view(loadSessionDir(fixtureDir(f), { manifest: BUILTIN, throughLine: l }));
        const held = sum(x.blocks.filter((b) => b.inWindow && b.scope === "main").map((b) => b.tokens));
        const last = stepsFor(x).at(-1)!;
        expect(Math.abs(last.used - held), `${f} line ${l}`).toBeLessThanOrEqual(1);
        if (!x.window.usageKnown) expect(last.estimated, `${f} line ${l}`).toBe(true);
      }
    }
  });

  it("AC-10 a replay before the compaction shows the blocks that it removed", () => {
    const x = view(loadSessionDir(fixtureDir("f04-compaction"), { manifest: BUILTIN }));
    const gone = x.blocks.filter((b) => b.evictedAt !== undefined);
    expect(gone.length).toBeGreaterThan(0);
    expect(gone.every((b) => !b.inWindow)).toBe(true);
    const at = gone[0]!.evictedAt!;
    const list = stepsFor(x);
    const before = blocksAt(x.blocks, list[at - 1]!, false);
    expect(gone.every((g) => before.some((b) => b.id === g.id && b.inWindow))).toBe(true);
    expect(before.filter((b) => b.chars > 0).some((b) => b.id === gone[0]!.id && b.tokens > 0)).toBe(true);
    expect(blocksAt(x.blocks, list[at]!, false).some((b) => b.id === gone[0]!.id)).toBe(false);
  });
});

describe("harness parts", () => {
  it("AC-26 every built-in type has the part that the design gives it", () => {
    const parts = Object.fromEntries(BUILTIN.manifest.types.map((t) => [t.id, aspectOf(t)]));
    expect(parts).toMatchObject({
      "system.instructions": "System prompt", "tools.builtin_specs": "Tool schemas", "tools.mcp_specs": "Tool schemas", "tools.loaded_specs": "Tool schemas",
      "index.skills": "Skills", "skill.body": "Skills", "steering.global": "Steering", "resource.agent_file": "Steering", workspace: "Steering", attached_file: "Files",
      "user.prompt": "Conversation", "assistant.reasoning": "Conversation", "assistant.response": "Conversation", "tool.call": "Tool calls", "tool.result": "Tool output",
      "subagent.exchange": "Sub-agents", unattributed: "Other",
    });
  });

  it("AC-13 a user type takes the part of its category, or the one it names", () => {
    const type = { id: "shell", group: "tool-io", category: "toolIO", label: "Shell", icon: "terminal", color: "#0f766e" };
    const of = (t: object) => {
      const r = tryManifest({ schema: 1, types: [t] });
      return r.ok ? aspectOf(r.compiled.byId.get("shell")!) : r.error;
    };
    expect(of(type)).toBe("Tool output");
    expect(of({ ...type, aspect: "Files" })).toBe("Files");
    expect(of({ ...type, aspect: "Shell" })).toContain("types[0].aspect: must be one of");
  });
});

describe("inside a block", () => {
  it("AC-06 a call is limited when its arguments ask for part of the output", () => {
    const limited = (args: object): boolean => {
      const e = decodeLine(JSON.stringify({ id: "x", payload: { type: "tool_call", toolCallId: "1", toolName: "execute_bash", args } }), { line: 0, offset: 0, length: 1 });
      return e.ok && e.event.kind === "tool_call" && e.event.limited === true;
    };
    for (const a of [{ command: "npm test | tail -20" }, { command: "aws logs tail x --max-items 5" }, { command: "head -5 a.txt" }, { path: "a", start_line: 5 }, { operations: [{ path: "a", limit: 10 }] }]) expect(limited(a), JSON.stringify(a)).toBe(true);
    for (const a of [{ command: "npm test" }, { command: "git checkout header" }, { path: "a" }, { path: "a", limit: null }]) expect(limited(a), JSON.stringify(a)).toBe(false);
  });

  it("AC-06 a skill splits at its headings, not at a comment in a code block", () => {
    const text = "Intro\n# Title\ntext\n## One\n```sh\n## not a heading\n```\n## Two\nend\n";
    const parts = skillSections(text, text.length);
    expect(parts.map((p) => p.name)).toEqual(["Before the first heading", "Title", "One", "Two"]);
    expect(sum(parts.map((p) => p.chars))).toBeCloseTo(text.length, 6);
    expect(skillSections("no headings", 11)).toEqual([]);
  });

  it("AC-15 a secret in a heading is masked", () => {
    const parts = skillSections(`## Key AKIAIOSFODNN7EXAMPLE\na\n## Two\nb\n`, 40);
    expect(JSON.stringify(parts)).not.toContain("AKIAIOSFODNN7EXAMPLE");
  });

  it("AC-06 what was never used follows from the calls up to that request", () => {
    const did = activityOf(seenAt(v.blocks, steps.at(-1)!));
    const of = (find: (b: Block) => boolean, a = did): Child[] | undefined => childrenOf(v.blocks.find(find)!, a);
    // The session called the MCP tools twice, and Kiro CLI does not name the others.
    expect(of((b) => b.id === "mcpTools:mcp")).toBeUndefined();
    expect(of((b) => b.id === "toolSpecs:builtin")).toBeUndefined();
    expect(of((b) => b.id === "mcpTools:mcp", activityOf([]))).toMatchObject([{ unused: true, calls: 0 }]);
    expect(of((b) => b.id === "skillsIndex:index")).toMatchObject([{ name: "frontend-design", loaded: true, unused: false }, { name: "3 skills not loaded", count: 3, unused: true }]);
    const spec = (b: Block): boolean => b.type === "tools.loaded_specs";
    expect(of(spec)).toMatchObject([{ name: "search_docs", server: "docs-server", calls: 1, unused: false }]);
    expect(of(spec, activityOf([]))).toMatchObject([{ calls: 0, unused: true }]);
    expect(of((b) => b.type === "skill.body")!.every((c) => !c.unused)).toBe(true);
  });
});

describe("loads through load_resource (D-147)", () => {
  const text = `# review\n\n${"Check one invented thing. ".repeat(400)}`;
  let n = 0;
  /** A session with one load_resource call, with the skill marker on the call, on the result, or nowhere. */
  function load(id: string, marker: { call?: boolean; result?: boolean } = {}): { blocks: Block[]; found: Finding[] } {
    const sid = `sess_5a000000-0000-4000-8000-0000000001${String(++n).padStart(2, "0")}`;
    const dc: Record<string, Json> = { type: "skill", displayName: "review", uri: "file:///skills/review/SKILL.md" };
    const clock = new Clock("2026-11-20T09:00:00.000Z");
    const t = new Trace(clock, { agent: "vibe", model: "claude-sonnet-5.5" });
    t.user("Review it", { tag: "p1" }).turnStart("e5a00000-0000-4000-8000-000000000001", "p1");
    t.call("t1", "load_resource", { id }, marker.call ? { disclosedContext: dc } : {}).result("t1", text);
    if (marker.result) (t.lines.at(-1) as unknown as { payload: { _meta: { kiro: Record<string, Json> } } }).payload._meta.kiro.disclosedContext = dc;
    t.usage(10);
    const dir = join(home, "sessions", "0a5a00000000005b", sid);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "session.json"), JSON.stringify(sessionJson({ id: sid, title: "loads", agent: "vibe", model: "claude-sonnet-5.5", effort: "medium", workspace: "/work/app", createdAt: "2026-11-20T09:00:00.000Z", lastModifiedAt: clock.now(), windowTokens: 200_000 })));
    writeFileSync(join(dir, "messages.jsonl"), t.lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
    const x = view(loadSessionDir(dir, { manifest: BUILTIN }));
    addParts(x.blocks, findSession(home, sid, { fs: nodeFs })!, nodeFs, new Map());
    const last = stepsFor(x).at(-1)!;
    return { blocks: x.blocks, found: findingsOf(blocksAt(x.blocks, last, true), activityOf(seenAt(x.blocks, last)), last.used, true) };
  }

  it("AC-06 a skill load is a skill wherever the store puts the marker, and never an unused tool", () => {
    for (const marker of [{ call: true }, { result: true }, { call: true, result: true }, {}]) {
      const { blocks, found } = load("skill::review", marker);
      const why = JSON.stringify(marker);
      const result = blocks.find((b) => b.type === "skill.body");
      expect(result, why).toMatchObject({ title: "Skill: review", category: "skills", meta: { skill: "review" } });
      expect(blocks.find((b) => b.type === "tool.call")!.call!.target, why).toBe("review");
      expect(blocks.some((b) => b.call?.loads), why).toBe(false);
      expect(found.filter((f) => f.id.startsWith("tools-unused")), why).toEqual([]);
    }
  });

  it("AC-06 a tool that load_resource loads and no call uses is still reported", () => {
    for (const id of ["tool::remote_web_search", "docs-server::search_docs"]) {
      const { blocks, found } = load(id);
      expect(blocks.some((b) => b.type === "skill.body")).toBe(false);
      expect(found.filter((f) => f.id.startsWith("tools-unused")), id).toHaveLength(1);
    }
  });
});

describe("findings", () => {
  const at = (s: Step): Finding[] => findingsOf(blocksAt(v.blocks, s, s === steps.at(-1)), activityOf(seenAt(v.blocks, s)), s.used, v.window.hasBreakdown);

  it("AC-21 large outputs, failed calls and denied calls are found, the worst first", () => {
    const found = at(steps.at(-1)!);
    expect(found[0]).toMatchObject({ id: "large-output", severity: "high" });
    const top = v.blocks.find((b) => b.id === found[0]!.blocks[0])!;
    expect(top.call!.target).toBe("npm test -- --verbose");
    // Four failed calls would include the cancelled one: that is not a failure.
    expect(found.find((f) => f.id === "failed")!.title).toBe("3 calls failed");
    expect(found.find((f) => f.id === "denied")).toMatchObject({ title: "1 call was denied", severity: "low" });
    expect(found.find((f) => f.id === "mcp-unused")).toBeUndefined();
  });

  it("AC-21 in a replay the findings are those of that request", () => {
    expect(at(steps[1]!).map((f) => f.id)).toContain("mcp-unused");
    expect(at(steps[1]!).map((f) => f.id)).not.toContain("failed");
    expect(findingsOf([], activityOf([]), 0, true)).toEqual([]);
  });

  it("AC-21 a large always-on block without a breakdown is a high finding, also in a replay (D-145)", () => {
    const x = view(loadSessionDir(join(home, "sessions", "0a5a00000000005a", FIRST_TURN_ID), { manifest: BUILTIN }));
    expect(x.window.hasBreakdown).toBe(false);
    const list = stepsFor(x);
    const last = list.at(-1)!;
    const block = x.blocks.find((b) => b.id === "unattributed:always-on")!;
    const of = (s: Step): Finding[] => findingsOf(blocksAt(x.blocks, s, s === last), activityOf(seenAt(x.blocks, s)), s.used, false);
    expect(of(last)[0]).toMatchObject({ id: "always-on-unsplit", severity: "high", tokens: block.tokens, blocks: [block.id] });
    expect(of(list[1]!)[0]).toMatchObject({ id: "always-on-unsplit", severity: "high" });
    // Below 15% of used there is no card.
    expect(findingsOf([{ ...block, tokens: 1400 }], activityOf([]), 10_000, false)).toEqual([]);
  });

  it("AC-21 with a breakdown there is no such finding, and the MCP and skill rules run (D-145)", () => {
    const all = steps.map((s) => at(s).map((f) => f.id));
    expect(all.flat()).not.toContain("always-on-unsplit");
    expect(all[1]).toContain("mcp-unused");
  });
});
