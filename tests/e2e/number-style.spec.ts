import { test, expect } from "./harness.js";

test.use({ viewport: { width: 1500, height: 1000 } });

test("AC-21 the k/M switch redraws counts without remounting panels", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));

  const top = page.getByTestId("top-list");
  await page.getByRole("button", { name: "Show top 20" }).click();
  const topRows = await top.locator("li").count();
  expect(topRows).toBeGreaterThan(5);

  const rows = page.getByTestId("block-rows");
  await rows.evaluate((el) => {
    el.scrollTop = 200;
  });
  await expect.poll(() => rows.evaluate((el) => el.scrollTop)).toBeGreaterThan(150);

  await // dispatchEvent keeps Playwright from scrolling the row into view.
  await rows.locator("[role=row][data-block]").nth(5).dispatchEvent("click");
  const drill = page.getByTestId("drilldown");
  await expect(drill).toBeVisible();
  await expect(page.getByTestId("dd-content")).toBeVisible();
  const scrollBefore = await rows.evaluate((el) => el.scrollTop);

  const contentRequests: string[] = [];
  page.on("request", (r) => {
    if (/\/api\/sessions\/[^/]+\/blocks\//.test(new URL(r.url()).pathname)) contentRequests.push(r.url());
  });

  const legend = page.getByTestId("legend");
  // The open drill-down covers the switch, so the click goes straight to the button.
  await expect(legend).toContainText("21,913");
  await page.getByRole("button", { name: "1.2k" }).dispatchEvent("click");

  await expect(legend).toContainText("21.9k");
  await expect(legend).not.toContainText("21,913");
  await expect(drill).toBeVisible();
  await expect(page.getByTestId("dd-content")).toBeVisible();
  await expect(top.locator("li")).toHaveCount(topRows);
  const scrollAfter = await rows.evaluate((el) => el.scrollTop);
  expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThan(5);
  expect(scrollAfter).toBeGreaterThan(150);

  await page.getByRole("button", { name: "1,234" }).dispatchEvent("click");
  await expect(legend).toContainText("21,913");
  expect(contentRequests).toEqual([]);
});
