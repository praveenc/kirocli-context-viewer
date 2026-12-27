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

  /** The files under `dir` that match, one entry per match. */
  const hits = (dir: string, re: RegExp): string[] => files(join(REPO, dir)).flatMap((f) => [...readFileSync(f, "utf8").matchAll(re)].map(() => relative(REPO, f)));

  it("AC-30 one module of src/core reads session.json (#99)", () => {
    expect(hits(join("src", "core"), /"session\.json"/g)).toEqual([join("src", "core", "store", "discovery.ts")]);
  });

  it("AC-30 only isCallBlock compares a call id with a block id", () => {
    expect(hits("src", /\b(\w+)\.call\??\.id === \1\.id\b/g)).toEqual([join("src", "core", "ledger", "consumers.ts")]);
  });

  it("AC-30 each hook under src/web has one definition", () => {
    const names = files(join(REPO, "src", "web")).flatMap((f) => [...readFileSync(f, "utf8").matchAll(/\bfunction (use[A-Z]\w*)/g)].map((m) => m[1]!));
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });

  it("AC-30 the server checks the reveal header in one place", () => {
    expect(hits(join("src", "server"), /(?<!function )\brevealAllowed\(/g)).toEqual([join("src", "server", "app.ts")]);
  });

  it("AC-30 no component formats characters as tokens", () => {
    expect(hits(join("src", "web"), /\bfmtTokens\([^()]*[cC]hars\b/g)).toEqual([]);
  });
});
