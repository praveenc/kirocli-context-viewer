import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { REPO } from "../helpers/live-writer.js";

const read = (p: string): string => readFileSync(join(REPO, p), "utf8");

it("AC-30 every branch needs all criteria: no workflow passes --through (#100)", () => {
  const dir = join(".github", "workflows");
  expect(readdirSync(join(REPO, dir)).filter((f) => read(join(dir, f)).includes("--through"))).toEqual([]);
});

it("AC-30 git ignores evidence/ (#101)", () => {
  expect(read(".gitignore").split("\n")).toContain("evidence/");
});

it("AC-30 Dependabot covers the actions and the npm packages (#102)", () => {
  const found = [...read(".github/dependabot.yml").matchAll(/package-ecosystem: (\S+)/g)].map((m) => m[1]);
  expect(found.sort()).toEqual(["github-actions", "npm"]);
});
