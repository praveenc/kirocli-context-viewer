// Guard for #38: a plain `npm test` must not rewrite the evidence of the last full run.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../helpers/live-writer.js";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|mjs)$/.test(e) ? [p] : [];
  });
}

describe("evidence writes", () => {
  it("AC-30 tests write into evidence/ only through writeEvidence, which needs KCV_EVIDENCE=1", () => {
    const helper = join(REPO, "tests", "helpers", "evidence.ts");
    const bad = files(join(REPO, "tests")).filter((f) => f !== helper && /["'`]evidence["'`/]/.test(readFileSync(f, "utf8")) && /\b(writeFileSync|appendFileSync|mkdirSync|createWriteStream)\b/.test(readFileSync(f, "utf8")) && /join\(REPO,\s*["']evidence["']/.test(readFileSync(f, "utf8")));
    expect(bad.map((f) => relative(REPO, f))).toEqual([]);
    expect(readFileSync(helper, "utf8")).toMatch(/process\.env\.KCV_EVIDENCE !== "1"/);
    expect(readFileSync(join(REPO, "scripts", "verify.mjs"), "utf8")).toMatch(/process\.env\.KCV_EVIDENCE = "1"/);
  });
});
