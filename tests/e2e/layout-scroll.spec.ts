// The session list wider than its panel shows a shadow at the hidden side (issue #21).
import { test, expect } from "./harness.js";
import { edgeShade, size } from "./layout-helpers.js";

test("AC-12 ui the session list wider than its panel shows a shadow at the hidden side at 1024 px (#21)", async ({ page, kcv }) => {
  await size(page, 1024);
  await page.goto(kcv.url);
  const list = page.locator(".sessions-scroll");
  await expect(page.getByTestId("picker")).toBeVisible();
  expect(await list.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  expect(await edgeShade(page, list, "left"), "no shadow at the left before a scroll").toBeLessThan(2);
  expect(await edgeShade(page, list, "right"), "shadow at the right").toBeGreaterThan(8);
});
