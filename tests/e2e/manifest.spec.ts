// A change to the user manifest reaches an open view with no reload (FR-9, D-79 review item S1).
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect } from "@playwright/test";
import { createApp } from "../../src/server/app.js";
import { REPO, listing, removeHome, tempHome } from "../helpers/live-writer.js";


test("AC-13 ui a manifest change reaches an open view with no reload, and so does a manifest error", async ({ page }) => {
  const home = tempHome("kcv-e2e-manifest-");
  const manifestPath = join(home, "block-types.json");
  const app = createApp({ kiroHome: home, webRoot: join(REPO, "dist", "web"), manifestPath, pollMs: 100 });
  const { url } = await app.listen(0);
  try {
    await page.goto(`${url}#/s/${listing().fixtures["f02-tools"]!.sessionId}`);
    await page.getByTestId("open-details").click();
    await page.locator("#tab-blocks").click();
    const legend = page.getByTestId("legend");
    await expect(legend).toContainText("Tool result");
    await page.evaluate(() => ((window as unknown as { __mark: number }).__mark = 1));

    writeFileSync(manifestPath, JSON.stringify({ schema: 1, types: [{ id: "tool.result", label: "Command output", color: "#00aa00" }] }));
    await expect(legend).toContainText("Command output", { timeout: 10_000 });
    await expect(legend).not.toContainText("Tool result");

    writeFileSync(manifestPath, "{ not json");
    await expect(page.locator(".topbar")).toContainText("Manifest:", { timeout: 10_000 });
    await expect(legend).toContainText("Tool result");
    // The page did not reload.
    expect(await page.evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBe(1);
  } finally {
    await app.close();
    removeHome(home);
  }
});
