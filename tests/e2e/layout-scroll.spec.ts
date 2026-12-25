// Layout checks at the window widths of the layout audit: scroll shadows of wide tables (issue #21).
import { test, expect } from "./harness.js";
import { edgeShade, size } from "./layout-helpers.js";

for (const [w, h] of [[1280, 800], [1440, 900], [1920, 1080]] as const)
  test(`AC-12 ui a table that is wider than its panel shows a shadow at the hidden side at ${w} px (#21)`, async ({ page, kcv }) => {
    await page.setViewportSize({ width: w, height: h });
    for (const f of ["f02-tools", "f08-switch"]) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      for (const sel of ["#turns .fd-scroll-x", "#startup .fd-scroll-x", '[data-testid="block-rows"]']) {
        const box = page.locator(sel).first();
        await box.evaluate((e) => (e.scrollLeft = 0));
        const wide = await box.evaluate((e) => e.scrollWidth > e.clientWidth + 1);
        const right = await edgeShade(page, box, "right");
        const left = await edgeShade(page, box, "left");
        const where = `${f} ${sel} at ${w} px`;
        expect(left, `${where}: no shadow at the left before a scroll`).toBeLessThan(2);
        if (!wide) {
          expect(right, `${where}: no shadow when the table fits`).toBeLessThan(2);
          continue;
        }
        expect(right, `${where}: shadow at the right`).toBeGreaterThan(8);
        // Scrolled to the end, the shadow moves to the left.
        await box.evaluate((e) => (e.scrollLeft = e.scrollWidth));
        expect(await edgeShade(page, box, "right"), `${where}: no shadow at the right at the end`).toBeLessThan(2);
        expect(await edgeShade(page, box, "left"), `${where}: shadow at the left at the end`).toBeGreaterThan(8);
      }
    }
  });

test("AC-12 ui the session list wider than its panel shows a shadow at the hidden side at 1024 px (#21)", async ({ page, kcv }) => {
  // The session list at 1024 px has the same cue.
  await size(page, 1024);
  await page.goto(kcv.url);
  const list = page.locator(".sessions-scroll");
  await expect(page.getByTestId("picker")).toBeVisible();
  expect(await list.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  expect(await edgeShade(page, list, "right"), "session list at 1024 px").toBeGreaterThan(8);
});
