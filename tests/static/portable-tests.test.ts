// Guards for #70: the tests must pass on Linux and on macOS.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO, listing } from "../helpers/live-writer.js";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(e) ? [p] : [];
  });
}
const tests = files(join(REPO, "tests")).filter((f) => !f.endsWith("portable-tests.test.ts"));

describe("portable tests", () => {
  it("AC-30 browser tests use ControlOrMeta for select, copy and paste shortcuts", () => {
    const bad = tests.filter((f) => /["'`]Control\+[ACVXacvx]["'`]/.test(readFileSync(f, "utf8")));
    expect(bad.map((f) => relative(REPO, f))).toEqual([]);
  });

  it("AC-30 no test path differs from a fixture path only in case (macOS ignores case)", () => {
    const names = new Set(Object.values(listing().fixtures).flatMap((f) => f.path.split("/")));
    const bad: string[] = [];
    for (const f of tests)
      for (const m of readFileSync(f, "utf8").matchAll(/["'`]([0-9A-Za-z_-]{8,})["'`]/g)) {
        const s = m[1]!;
        if (!names.has(s) && names.has(s.toLowerCase())) bad.push(`${relative(REPO, f)}: ${s}`);
      }
    expect(bad).toEqual([]);
  });
});
