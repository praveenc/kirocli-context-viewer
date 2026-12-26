// Guard for the documentation-only path of the CI gate: which changes skip the browser tests, and
// that verify-macos.yml ignores the same paths.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../helpers/live-writer.js";
import { DOC_PATHS, docsOnly } from "../../scripts/docs-only.mjs";

describe("documentation-only changes", () => {
  it("AC-30 only a change in which every file is documentation skips the browser tests", () => {
    expect(docsOnly(["README.md", "docs/decisions.md", "docs/images/turns.png", ".github/images/hero-dark.webp", ".claude/rules/web.md"])).toBe(true);
    for (const f of ["src/web/App.tsx", "package.json", "docs.ts", "src/web/notes.md", "fixtures/golden/README.md", "evidence/summary.md", ".github/workflows/verify.yml", ".claude/settings.json"])
      expect(docsOnly(["README.md", f]), f).toBe(false);
    expect(docsOnly([])).toBe(false);
  });

  it("AC-30 verify-macos.yml ignores the same paths", () => {
    const yml = readFileSync(join(REPO, ".github", "workflows", "verify-macos.yml"), "utf8");
    expect(JSON.parse(/paths-ignore: (\[.*\])/.exec(yml)?.[1] ?? "[]")).toEqual(DOC_PATHS);
  });
});
