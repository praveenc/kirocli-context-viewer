// The version note in the page footer (issue #49, D-114).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect } from "./harness.js";
import { REPO } from "../helpers/live-writer.js";

const pkg = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")) as { version: string };

test("AC-28 ui the footer shows the viewer version and the Kiro CLI version it was checked with", async ({ page, kcv }) => {
  await page.goto(kcv.url);
  const note = page.getByTestId("viewer-version");
  await expect(note).toHaveText(`Version ${pkg.version} · checked with kiro-cli 3.14`);
  await expect(note).toHaveAttribute("data-tip", /kcv doctor/);
  await expect(page.locator("header")).not.toContainText("checked with");
  await kcv.open(page, kcv.id("f02-tools"));
  await expect(note).toHaveText(`Version ${pkg.version} · checked with kiro-cli 3.14`);
});
