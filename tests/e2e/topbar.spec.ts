// The home button, the number style and the credits in the window panel.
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

test("counts switch between full digits and k or M, and the choice is kept", async ({ page, kcv }) => {
  // f02 has a 1,000,000-token window.
  await kcv.open(page, kcv.id("f02-tools"));
  await kcv.details(page, "blocks");
  const full = page.getByTestId("legend");
  await expect(full).toContainText(/\d,\d{3}/);
  await page.getByTestId("number-style").getByRole("button", { name: "1.2k" }).click();
  await expect(page.getByTestId("number-style").getByRole("button", { name: "1.2k" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("legend")).not.toContainText(/\d,\d{3}/);
  await expect(page.getByTestId("legend")).toContainText(/\d(\.\d)?k/);
  await expect(page.locator(".wbar-scale")).toContainText("1M tokens");
  await page.reload();
  await kcv.details(page, "blocks");
  await expect(page.locator(".wbar-scale")).toContainText("1M tokens");
  await page.getByTestId("number-style").getByRole("button", { name: "1,234" }).click();
  await expect(page.locator(".wbar-scale")).toContainText("1,000,000 tokens");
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
