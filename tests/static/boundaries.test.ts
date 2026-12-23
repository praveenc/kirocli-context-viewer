import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../helpers/live-writer.js";

function files(dir: string): string[] {
  const out: string[] = [];
  let entries: string[] = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.(ts|tsx)$/.test(e)) out.push(p);
  }
  return out;
}

/** Run-time import specifiers of a file: type-only imports are erased and do not count. */
function runtimeImports(src: string): string[] {
  const out: string[] = [];
  const re = /^\s*(import|export)\s+(?!type\s)(?:[^'";]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/gm;
  for (const m of src.matchAll(re)) out.push((m[2] ?? m[3])!);
  return out;
}

describe("static boundaries", () => {
  it("AC-30 dependency rule: src/core imports neither src/server nor src/web", () => {
    const bad: string[] = [];
    for (const f of files(join(REPO, "src", "core"))) {
      for (const spec of runtimeImports(readFileSync(f, "utf8"))) {
        if (/(^|\/)(server|web|cli)(\/|$)/.test(spec)) bad.push(`${relative(REPO, f)} -> ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("AC-30 core and server use the Node standard library only at run time", () => {
    const bad: string[] = [];
    for (const area of ["core", "server"]) {
      for (const f of files(join(REPO, "src", area))) {
        for (const spec of runtimeImports(readFileSync(f, "utf8"))) {
          if (!spec.startsWith("node:") && !spec.startsWith(".")) bad.push(`${relative(REPO, f)} -> ${spec}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("AC-30 package.json declares no run-time dependencies", () => {
    const pkg = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")) as { dependencies?: Record<string, string> };
    expect(Object.keys(pkg.dependencies ?? {})).toEqual([]);
  });
});
