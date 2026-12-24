import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../helpers/live-writer.js";

const IDS_MODULE = join("src", "core", "store", "ids.ts");

function files(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.(ts|tsx)$/.test(e)) out.push(p);
  }
  return out;
}

describe("single definitions", () => {
  it("AC-30 the session id pattern is a regex literal in one core module only", () => {
    const bad: string[] = [];
    for (const f of files(join(REPO, "src"))) {
      const rel = relative(REPO, f);
      if (rel === IDS_MODULE) continue;
      if (/\/\^sess_/.test(readFileSync(f, "utf8"))) bad.push(rel);
    }
    expect(bad).toEqual([]);
    expect(readFileSync(join(REPO, IDS_MODULE), "utf8")).toMatch(/\/\^sess_/);
  });

  it("AC-30 no weakest, worst or sumProvenance function is defined under src/web", () => {
    const re = /\bfunction\s+(weakest|worst|sumProvenance)\b|\b(?:const|let)\s+(weakest|worst|sumProvenance)\s*=/;
    const bad: string[] = [];
    for (const f of files(join(REPO, "src", "web"))) {
      if (re.test(readFileSync(f, "utf8"))) bad.push(relative(REPO, f));
    }
    expect(bad).toEqual([]);
  });
});
