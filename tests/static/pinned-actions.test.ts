// Guard for #51: every GitHub Action is pinned to a full commit SHA (GitHub security hardening guide).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../helpers/live-writer.js";

describe("workflow pins", () => {
  it("AC-30 every uses: line in .github/workflows names a 40-character commit SHA", () => {
    const dir = join(REPO, ".github", "workflows");
    const lines = readdirSync(dir)
      .filter((f) => /\.ya?ml$/.test(f))
      .flatMap((f) => readFileSync(join(dir, f), "utf8").split("\n").map((l, i) => ({ f, i: i + 1, l })))
      .filter((x) => /^\s*-?\s*uses:/.test(x.l));
    expect(lines.length).toBeGreaterThan(0);
    const bad = lines.filter((x) => !/uses:\s*[\w.-]+\/[\w./-]+@[0-9a-f]{40}(\s+#.*)?\s*$/.test(x.l)).map((x) => `${x.f}:${x.i} ${x.l.trim()}`);
    expect(bad).toEqual([]);
  });
});
