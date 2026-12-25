// Guard for the e2e shards of the CI gate: every spec file runs in exactly one shard, the shards are
// about equal in planned time, and durations.json knows every spec file.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../helpers/live-writer.js";
import { assignShards, listSpecFiles, readDurations } from "../../scripts/shards.mjs";

const yml = readFileSync(join(REPO, ".github", "workflows", "verify.yml"), "utf8");
const n = Number(/--shard \$\{\{ matrix\.shard \}\}\/(\d+)/.exec(yml)?.[1]);

describe("e2e shards", () => {
  const files = listSpecFiles(REPO);
  const durations = readDurations(REPO);

  it("AC-30 durations.json has an entry for every e2e spec file and no entry for a missing one", () => {
    expect(files.filter((f) => typeof durations[f] !== "number")).toEqual([]);
    expect(Object.keys(durations).filter((f) => !files.includes(f))).toEqual([]);
  });

  it("AC-30 the e2e shards of verify.yml hold every spec file except bench.spec.ts once, none is empty, and the largest is at most 1.5 times the mean", () => {
    expect(n).toBeGreaterThan(0);
    expect(files).not.toContain("bench.spec.ts");
    const shards = assignShards(files, durations, n);
    expect(shards).toHaveLength(n);
    expect(shards.flatMap((s) => s.files).sort()).toEqual([...files].sort());
    expect(shards.filter((s) => s.files.length === 0)).toEqual([]);
    const mean = shards.reduce((s, x) => s + x.seconds, 0) / n;
    expect(Math.max(...shards.map((s) => s.seconds))).toBeLessThanOrEqual(1.5 * mean);
  });
});
