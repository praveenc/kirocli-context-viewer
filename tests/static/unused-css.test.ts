import { readdirSync, readFileSync, statSync } from "node:fs";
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

// Classes that the code builds from state or data, so no literal word exists in a .ts/.tsx file.
// Key: class name. Value: why it is allowed.
const ALLOW: Record<string, string> = {
  // TopBar.tsx: className={`stream-${stream}`}
  "stream-live": "built from the stream state",
  "stream-stale": "built from the stream state",
  "stream-missing": "built from the stream state",
  "stream-loading": "built from the stream state",
  "stream-connecting": "built from the stream state",
  // common.tsx: className={`prov prov-${p}`}
  "prov-reported": "built from the provenance value",
  "prov-derived": "built from the provenance value",
  "prov-estimated": "built from the provenance value",
  // Timeline.tsx: className={`marker-${kind}`}
  "marker-compaction": "built from the marker kind",
  "marker-revert": "built from the marker kind",
  "marker-model": "built from the marker kind",
  "marker-agent": "built from the marker kind",
};

const WEB = join(REPO, "src", "web");

function cssClasses(): Map<string, string> {
  const found = new Map<string, string>();
  for (const f of walk(WEB, /\.css$/)) {
    const css = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    // Only selector text: everything before each "{". Strips declaration bodies, so values like 0.5s do not count.
    for (const sel of css.matchAll(/([^{}]+)\{/g)) {
      if (sel[1]!.trim().startsWith("@")) continue;
      for (const m of sel[1]!.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) if (!found.has(m[1]!)) found.set(m[1]!, relative(REPO, f));
    }
  }
  return found;
}

describe("static unused css", () => {
  it("AC-30 every css class is used in a .ts or .tsx file under src/web", () => {
    const code = walk(WEB, /\.(ts|tsx)$/).map((f) => readFileSync(f, "utf8")).join("\n");
    const words = new Set(code.match(/[A-Za-z_][\w-]*/g));
    // A class written as "a-b" may also be built from a template part such as `${x}-b`; the word check on each hyphen part is not used.
    const unused: string[] = [];
    for (const [cls, file] of cssClasses()) {
      if (!words.has(cls) && !(cls in ALLOW)) unused.push(`${cls} (${file})`);
    }
    expect(unused).toEqual([]);
  });

  it("AC-30 the css allow list has no stale entries", () => {
    const known = cssClasses();
    for (const cls of Object.keys(ALLOW)) expect(known.has(cls), cls).toBe(true);
  });
});
