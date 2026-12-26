// The home button, the unit of token counts and the credits in the window panel.
import { test, expect } from "./harness.js";
import { fmtCredits } from "../../src/web/lib/format.js";
import { listing } from "../helpers/live-writer.js";

test("AC-01 ui the home button closes the session and shows the list", async ({ page, kcv }) => {
  await page.goto(kcv.url);
  await expect(page.getByTestId("home")).toHaveCount(0);
  await kcv.open(page, kcv.id("f02-tools"));
  await page.getByTestId("home").click();
  await expect(page.getByTestId("picker")).toBeVisible();
  await expect(page.getByTestId("picker")).not.toHaveAttribute("role", "dialog");
  await expect(page.getByTestId("dashboard")).toHaveCount(0);
  await expect(page).not.toHaveURL(/#\/s\//);
  // Back returns to the session.
  await page.goBack();
  await expect(page.getByTestId("dashboard")).toBeVisible();
});

test("AC-21 ui token counts switch between k, M and raw, and the choice is kept", async ({ page, kcv }) => {
  // f02 has a 1,000,000-token window.
  await kcv.open(page, kcv.id("f02-tools"));
  const unit = (name: string) => page.locator(".topbar").getByTestId("number-unit").getByRole("button", { name, exact: true });
  const used = page.getByTestId("figure-window");
  await expect(unit("k")).toHaveAttribute("aria-pressed", "true");
  await expect(used).toContainText("of 1,000k tokens");
  await expect(page.getByTestId("finding-detail")).toContainText(/\dk tokens/);
  await unit("M").click();
  await expect(used).toContainText("of 1M tokens");
  await expect(page.getByTestId("finding-detail")).toContainText(/\dM tokens/);
  await page.reload();
  await expect(unit("M")).toHaveAttribute("aria-pressed", "true");
  await expect(used).toContainText("of 1M tokens");
  await unit("Raw").click();
  await expect(used).toContainText("of 1,000,000 tokens");
  // The same switch is in the drawer, which covers the top bar.
  await kcv.details(page, "blocks");
  await expect(page.locator(".wbar-scale")).toContainText("1,000,000 tokens");
  await page.getByTestId("details").getByTestId("number-unit").getByRole("button", { name: "k", exact: true }).click();
  await expect(page.locator(".wbar-scale")).toContainText("1,000k tokens");
});

test("AC-12 ui the window panel shows the session credits so far", async ({ page, kcv }) => {
  const f = listing().fixtures["f04-compaction"] as { credits?: { total?: number } } | undefined;
  await kcv.open(page, kcv.id("f04-compaction"));
  const top = (await page.getByTestId("top-credits").locator("b").textContent())!.trim();
  await kcv.details(page, "blocks");
  const cell = page.getByTestId("window-credits");
  await expect(cell).toContainText("Credits so far");
  await expect(cell.locator(".v")).toContainText(top);
  await expect(cell).toContainText("reported");
  if (f?.credits?.total !== undefined) await expect(cell.locator(".v")).toContainText(fmtCredits(f.credits.total));
});
