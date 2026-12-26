// The pure parts of the dashboard: the chart columns and the finding line.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { view, type LedgerView } from "../../src/core/ledger/ledger.js";
import { loadSessionDir } from "../../src/core/ledger/load.js";
import { BUILTIN } from "../../src/core/manifest/index.js";
import type { GroupTokens } from "../../src/core/types.js";
import { axisTop, biggestJump, binSize, columnsOf, GROUPS, replayStep, topBlocks } from "../../src/web/lib/chart.js";
import { failuresOf, findingOf } from "../../src/web/lib/finding.js";
import { inSelection, type SessionData } from "../../src/web/lib/store.js";
import { fixtureDir, removeHome } from "../helpers/live-writer.js";
import { FIRST_TURN_ID, SAMPLE_ID, writeSampleSessions } from "../helpers/sample-session.js";

let home = "";
beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), "kcv-dash-"));
  writeSampleSessions(home);
});
afterAll(() => removeHome(home));

const load = (dir: string): LedgerView => view(loadSessionDir(dir, { manifest: BUILTIN }));
const sample = (id: string): LedgerView => load(join(home, "sessions", "0a5a00000000005a", id));
const data = (v: LedgerView): SessionData => ({ ...v, byId: new Map(v.blocks.map((b) => [b.id, b])) }) as unknown as SessionData;
const sum = (g: GroupTokens): number => GROUPS.reduce((s, k) => s + g[k], 0);

describe("chart columns", () => {
  it("AC-12 there is one column per request after the startup column, and the last one is the window now", () => {
    const v = sample(SAMPLE_ID);
    const cols = columnsOf(v.usage, v.window);
    expect(cols.map((c) => c.request)).toEqual([0, ...v.usage.map((_, i) => i + 1)]);
    expect(cols.at(-1)!.total).toBeCloseTo(v.window.usedTokens, 3);
    for (const c of cols) expect(c.total).toBeCloseTo(sum(c.groups), 6);
    const jump = biggestJump(cols)!;
    expect(jump.turn).toBe(8);
    expect(topBlocks(v.blocks).get(jump.request)!.call!.target).toBe("npm test -- --verbose");
  });

  it("AC-10 a compaction adds nothing, and the unknown figure after it is an estimate", () => {
    const v = load(fixtureDir("f04-compaction"));
    const cols = columnsOf(v.usage, v.window);
    expect(cols.every((c) => c.added >= 0)).toBe(true);
    expect(cols.filter((c) => c.estimated)).toHaveLength(1);
    expect(biggestJump(cols)!.turn).toBe(2);
  });

  it("AC-12 a session with no usage figure still has its startup column", () => {
    const v = sample(SAMPLE_ID);
    const cols = columnsOf([], v.window);
    expect(cols[0]!.request).toBe(0);
    expect(biggestJump(columnsOf([], { ...v.window, groups: { ...v.window.groups, "tool-io": 0, conversation: 0, "on-demand": 0, other: 0 } }))).toBeUndefined();
  });

  it("AC-12 the axis ends above the highest column, and many requests share columns", () => {
    expect([1, 3.9, 9.6, 27, 78, 95].map(axisTop)).toEqual([4, 10, 10, 40, 100, 100]);
    expect(binSize(100, 800)).toBe(1);
    expect(binSize(4000, 800)).toBe(13);
  });

  it("AC-12 a replay takes at most about 12 seconds, however many columns it has", () => {
    expect(replayStep(7)).toBe(700);
    for (const n of [20, 100, 300]) expect(replayStep(n) * n).toBeLessThanOrEqual(12_000);
  });
});

describe("finding", () => {
  it("AC-21 it names the biggest cost, and startup when that is larger", () => {
    const a = findingOf(data(sample(SAMPLE_ID)));
    expect(a.headline).toMatch(/^Turn 8’s command output is the biggest single cost/);
    expect(a.detail).toMatch(/Startup takes .* fs_read src\/App\.tsx ran 3 times .* 5 failed or blocked calls wasted/);
    const b = findingOf(data(sample(FIRST_TURN_ID)));
    expect(b.headline).toMatch(/^Startup is the biggest cost/);
    expect(b.detail).toContain("load_resource tool::remote_web_search");
  });

  it("AC-21 failures count each call once and add the tokens of the call and its result", () => {
    const v = sample(SAMPLE_ID);
    const f = failuresOf(v.blocks);
    expect(f).toMatchObject({ calls: 5, tool: "remote_web_search", toolCalls: 3 });
    const bad = v.blocks.filter((b) => inSelection(b, { k: "failed" }));
    expect(bad).toHaveLength(10);
    expect(f.tokens).toBeCloseTo(bad.reduce((s, b) => s + b.tokens, 0), 6);
    expect(v.blocks.filter((b) => inSelection(b, { k: "failed", tool: "execute_bash" }))).toHaveLength(2);
  });

  it("AC-21 every fixture gives a sentence", () => {
    for (const f of ["f01-single-turn", "f03-subagent", "f05-revert", "f06-first-turn", "f07-drift", "f09-secrets"]) {
      const { headline } = findingOf(data(load(fixtureDir(f))));
      expect(headline, f).toMatch(/^[A-Z].*\.$/);
      expect(headline, f).not.toMatch(/undefined|NaN/);
    }
  });
});
