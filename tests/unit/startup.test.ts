import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUILTIN } from "../../src/core/manifest/index.js";
import { loadSessionDir } from "../../src/core/ledger/load.js";
import { view } from "../../src/core/ledger/ledger.js";
import { fixtureDir } from "../helpers/live-writer.js";

// Review finding 2: FR-11 asks for every always-on component "with its size at the first anchor".
// The first anchor with a split is the first session_start that follows a breakdown.

const firstSplitLine = (f: string) =>
  readFileSync(join(fixtureDir(f), "messages.jsonl"), "utf8")
    .split("\n")
    .findIndex((l) => l.includes('"type":"session_start"'));

const alwaysOn = (f: string, line?: number) =>
  view(loadSessionDir(fixtureDir(f), line === undefined ? { manifest: BUILTIN } : { manifest: BUILTIN, throughLine: line }))
    .blocks.filter((b) => b.inWindow && b.scope === "main" && b.group === "always-on")
    .map((b) => ({ id: b.id, chars: b.chars, tokens: b.tokens, pct: b.pctOfWindow }))
    .sort((a, b) => a.id.localeCompare(b.id));

describe("startup budget", () => {
  for (const f of ["f01-single-turn", "f02-tools", "f03-subagent", "f04-compaction", "f05-revert", "f08-switch"]) {
    it(`AC-27 ${f}: the startup snapshot holds the always-on sizes at the first anchor after the split`, () => {
      const line = firstSplitLine(f);
      const end = view(loadSessionDir(fixtureDir(f), { manifest: BUILTIN }));
      expect(end.startup).not.toBeNull();
      expect(end.startup!.line).toBe(line);
      const got = end.startup!.blocks.map((b) => ({ id: b.id, chars: b.chars, tokens: b.tokens, pct: b.pctOfWindow })).sort((a, b) => a.id.localeCompare(b.id));
      expect(got).toEqual(alwaysOn(f, line));
    });
  }

  it("AC-27 f04-compaction: later breakdowns do not change the startup snapshot", () => {
    const line = firstSplitLine("f04-compaction");
    const sum = (xs: { tokens: number }[]) => xs.reduce((a, x) => a + x.tokens, 0);
    const first = sum(alwaysOn("f04-compaction", line));
    const endNow = sum(alwaysOn("f04-compaction"));
    expect(Math.abs(first - endNow)).toBeGreaterThan(100); // the fixture does move them
    expect(sum(view(loadSessionDir(fixtureDir("f04-compaction"), { manifest: BUILTIN })).startup!.blocks)).toBeCloseTo(first, 6);
  });

  it("AC-27 a session with no breakdown or no session_start has no startup snapshot yet", () => {
    expect(view(loadSessionDir(fixtureDir("f06-first-turn"), { manifest: BUILTIN })).startup).toBeNull();
    const line = firstSplitLine("f02-tools");
    expect(view(loadSessionDir(fixtureDir("f02-tools"), { manifest: BUILTIN, throughLine: line - 1 })).startup).toBeNull();
  });
});
