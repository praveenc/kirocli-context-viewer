import { test, expect } from "./harness.js";

test.use({ viewport: { width: 1500, height: 1000 } });

test("AC-21 the unit switch redraws counts without remounting panels", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await page.getByRole("button", { name: "Item", exact: true }).click();
  await page.getByRole("button", { name: /^Show all/ }).click();
  const consumers = page.getByTestId("consumer");
  const rowCount = await consumers.count();
  expect(rowCount).toBeGreaterThan(8);
  await consumers.first().getByRole("button").click();
  const inspector = page.getByTestId("inspector");
  await expect(page.getByTestId("insp-content")).toBeVisible();

  await kcv.details(page, "blocks");
  const rows = page.getByTestId("block-rows");
  await rows.evaluate((el) => {
    el.scrollTop = 200;
  });
  await expect.poll(() => rows.evaluate((el) => el.scrollTop)).toBeGreaterThan(150);
  const scrollBefore = await rows.evaluate((el) => el.scrollTop);

  const contentRequests: string[] = [];
  page.on("request", (r) => {
    if (/\/api\/sessions\/[^/]+\/(blocks|components)\//.test(new URL(r.url()).pathname)) contentRequests.push(r.url());
  });

  const legend = page.getByTestId("legend");
  const unit = (name: string) => page.getByTestId("details").getByTestId("number-unit").getByRole("button", { name, exact: true });
  await expect(legend).toContainText("21.9k");
  await unit("Raw").click();
  await expect(legend).toContainText("21,913");
  await expect(consumers.first()).toContainText("21,913");
  await unit("k").click();
  await expect(legend).toContainText("21.9k");
  await expect(legend).not.toContainText("21,913");
  await expect(consumers.first()).toContainText("21.9k");
  await expect(inspector.getByTestId("cost")).toContainText("21.9k");
  await expect(consumers).toHaveCount(rowCount);
  const scrollAfter = await rows.evaluate((el) => el.scrollTop);
  expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThan(5);

  expect(contentRequests).toEqual([]);
});
