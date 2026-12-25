// Guard for the parallel CI gate: every part of scripts/verify.mjs runs in a job of verify.yml,
// every such job reaches the verify job's --collect, and the e2e shard count matches the matrix.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../helpers/live-writer.js";

const yml = readFileSync(join(REPO, ".github", "workflows", "verify.yml"), "utf8");
const verifyMjs = readFileSync(join(REPO, "scripts", "verify.mjs"), "utf8");

// Top-level jobs: two-space keys under `jobs:`, each body up to the next such key.
function jobs(): Map<string, string> {
  const text = yml.slice(yml.indexOf("\njobs:\n") + 7);
  const out = new Map<string, string>();
  const heads = [...text.matchAll(/^ {2}([\w-]+):\s*$/gm)];
  heads.forEach((m, i) => out.set(m[1]!, text.slice(m.index, heads[i + 1]?.index ?? text.length)));
  return out;
}

describe("CI jobs", () => {
  it("AC-30 every verify.mjs part runs in a verify.yml job whose evidence the verify job collects, and the e2e shards match the matrix", () => {
    const all = jobs();
    const gate = all.get("verify") ?? "";
    expect(gate).toMatch(/verify\.mjs --collect/);
    expect(gate).toMatch(/download-artifact@[0-9a-f]{40}[\s\S]*pattern:\s*evidence-\*[\s\S]*merge-multiple:\s*true/);
    expect(gate).toMatch(/needs\.\*\.result/);
    const needs = (/needs:\s*\[([^\]]*)\]/.exec(gate)?.[1] ?? "").split(",").map((s) => s.trim());

    const parts = JSON.parse(/const PARTS = (\[[^\]]*\])/.exec(verifyMjs)?.[1] ?? "[]") as string[];
    expect(parts.length).toBeGreaterThan(0);
    const bad: string[] = [];
    const ran = new Set<string>();
    for (const [name, body] of all) {
      for (const m of body.matchAll(/verify\.mjs --part (\w+)/g)) {
        ran.add(m[1]!);
        if (!parts.includes(m[1]!)) bad.push(`${name}: unknown part ${m[1]}`);
        if (!needs.includes(name)) bad.push(`${name}: not in the needs of the verify job`);
        if (!/upload-artifact@[0-9a-f]{40}[\s\S]*if:\s*always\(\)[\s\S]*name:\s*evidence-[^\n]+\n\s*path:\s*evidence\/?\s*\n/.test(body)) bad.push(`${name}: no evidence-* upload of evidence/ with if: always()`);
      }
    }
    for (const p of parts) if (!ran.has(p)) bad.push(`part ${p} runs in no job`);
    expect(bad).toEqual([]);

    const e2e = all.get("e2e") ?? "";
    const matrix = /shard:\s*\[([^\]]*)\]/.exec(e2e)?.[1]?.split(",").map((s) => s.trim()) ?? [];
    const n = /--shard \$\{\{ matrix\.shard \}\}\/(\d+)/.exec(e2e)?.[1];
    expect(matrix.length).toBeGreaterThan(0);
    expect(matrix).toEqual(Array.from({ length: Number(n) }, (_, i) => String(i + 1)));
  });
});
