// Checks that the docs and the test names match the code (issue #43).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../helpers/live-writer.js";

function walk(dir: string, re: RegExp): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...walk(p, re));
    else if (re.test(e)) out.push(p);
  }
  return out;
}

const read = (rel: string) => readFileSync(join(REPO, rel), "utf8");

/** Route labels that handle() in app.ts returns. Each label names one route. */
function appRoutes(): string[] {
  const src = read("src/server/app.ts");
  const labels = new Set<string>();
  for (const m of src.matchAll(/return\s+"(\/[^"]*)"\s*;/g)) labels.add(m[1]!);
  return [...labels];
}

/** Route paths in the table of spec section 11.2: rows that start with "| `GET ". */
function specRoutes(): string[] {
  const out = new Set<string>();
  for (const line of read("docs/spec.md").split("\n")) {
    const m = /^\| `GET (\/[^`?\s]*)/.exec(line);
    if (m) out.add(m[1]!);
  }
  return [...out];
}

/** Normalize a route so `:blockId` in the spec and `:block` in the code compare equal. */
const norm = (r: string) => r.replace(/:[A-Za-z]+/g, ":p");

/** Test names: the first string literal of it(), test() and describe(). */
function testNames(): { file: string; name: string }[] {
  const out: { file: string; name: string }[] = [];
  for (const f of walk(join(REPO, "tests"), /\.(test|spec)\.tsx?$/)) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/\b(?:it|test|describe)(?:\.\w+)?\(\s*(["'`])((?:\\.|(?!\1).)*)\1/g)) {
      out.push({ file: relative(REPO, f), name: m[2]! });
    }
  }
  return out;
}

describe("docs match code", () => {
  it("AC-30 every route that app.ts serves is in the route table of spec section 11.2", () => {
    const code = appRoutes().filter((r) => !/\*$/.test(r)); // "/api/sessions/:id/*" and "/api/*" are 404 labels
    expect(code.length, "found no route label in app.ts").toBeGreaterThanOrEqual(8);
    const spec = new Set(specRoutes().map(norm));
    // The per-session 404 label is not a route; the table shows the routes under it.
    const missing = code.filter((r) => r !== "/api/sessions/:id").filter((r) => !spec.has(norm(r)));
    expect(missing, "routes in app.ts that spec section 11.2 lacks").toEqual([]);
  });

  it("AC-30 every test name with an AC id names an id that is in scripts/criteria.json", () => {
    const ids = new Set((JSON.parse(read("scripts/criteria.json")) as { id: string }[]).map((c) => c.id));
    const bad: string[] = [];
    for (const t of testNames()) {
      for (const id of t.name.match(/\bAC-\d+\b/g) ?? []) if (!ids.has(id)) bad.push(`${t.file}: ${t.name}`);
    }
    expect(ids.size).toBe(30);
    expect(bad).toEqual([]);
  });

  it("AC-30 the old list order text (D-62) is in no test name, no user guide and no README", () => {
    const re = /live (sessions|ones) first/i;
    const bad: string[] = [];
    for (const t of testNames()) if (re.test(t.name)) bad.push(`${t.file}: ${t.name}`);
    for (const f of ["docs/guide.md", "README.md"]) {
      if (existsSync(join(REPO, f)) && re.test(read(f))) bad.push(f);
    }
    expect(bad).toEqual([]);
  });
});
