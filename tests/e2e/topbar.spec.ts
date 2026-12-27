// The header: the way back to the list, the color theme, and the session at a glance.
import { test, expect } from "./harness.js";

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

test("AC-26 ui the theme follows the system until you choose one, and the choice is kept", async ({ page, kcv }) => {
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const theme = (name: string) => page.getByTestId("theme").getByRole("button", { name });
  await page.emulateMedia({ colorScheme: "light" });
  await kcv.open(page, kcv.id("f02-tools"));
  const light = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  const dark = await background();
  expect(dark).not.toBe(light);
  await theme("Light").click();
  expect(await background()).toBe(light);
  await page.reload();
  await expect(theme("Light")).toHaveAttribute("aria-pressed", "true");
  expect(await background()).toBe(light);
  await theme("Auto").click();
  expect(await background()).toBe(dark);
});

test("AC-12 ui the header shows the model, the effort, the agent, the turns and the requests", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("tool outcomes");
  const meta = page.getByTestId("session-meta");
  for (const text of ["claude-opus-5.5", "demo-builder", /\d turns, \d+ requests/, kcv.id("f02-tools")]) await expect(meta).toContainText(text);
});

test("AC-21 ui the page opens from storage that is blocked", async ({ page, kcv }) => {
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", { get: () => { throw new Error("blocked"); } }));
  await kcv.open(page, kcv.id("f02-tools"));
  await page.getByTestId("number-style").getByRole("button", { name: "1,234" }).click();
  await expect(page.getByTestId("figure-used")).toContainText("1,000,000");
});
