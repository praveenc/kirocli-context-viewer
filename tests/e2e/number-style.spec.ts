import { test, expect } from "./harness.js";

test("AC-21 ui the number style changes every count in place, reads nothing again, and is kept", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await kcv.showAll(page);
  const rows = page.getByTestId("table-row");
  await rows.first().click();
  await expect(page.getByTestId("insp-content")).toBeVisible();
  const style = (name: string) => page.getByTestId("number-style").getByRole("button", { name, exact: true });
  await expect(style("1.2k")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("figure-used")).toContainText("of 1.00M");
  const short = await rows.first().locator(".tok").textContent();
  expect(short).toMatch(/k$/);

  await page.evaluate(() => scrollTo(0, 900));
  const at = await page.evaluate(() => scrollY);
  const reads: string[] = [];
  page.on("request", (r) => {
    if (/\/api\/sessions\/[^/]+\/blocks\//.test(new URL(r.url()).pathname)) reads.push(r.url());
  });
  await style("1,234").click();
  for (const el of [rows.first(), page.getByTestId("inspector").locator(".nums"), page.getByTestId("legend"), page.getByTestId("waterfall")]) await expect(el).toContainText(/\d,\d{3}/);
  await expect(page.getByTestId("figure-used")).toContainText("of 1,000,000");
  expect(Math.abs((await page.evaluate(() => scrollY)) - at)).toBeLessThan(5);
  expect(reads).toEqual([]);

  await page.reload();
  await expect(style("1,234")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("figure-used")).toContainText("of 1,000,000");
  await style("1.2k").click();
  await expect(rows.first().locator(".tok")).toHaveText(short!);
});
