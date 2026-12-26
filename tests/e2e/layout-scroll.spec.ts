// Layout checks at the window widths of the layout audit: scroll shadows of wide tables (issue #21).
import { test, expect } from "./harness.js";
import { edgeShade, size } from "./layout-helpers.js";

for (const [w, h] of [[768, 900], [1280, 800], [1920, 1080]] as const)
  test(`AC-12 ui a table that is wider than its panel shows a shadow at the hidden side at ${w} px (#21)`, async ({ page, kcv }) => {
    await page.setViewportSize({ width: w, height: h });
    for (const f of ["f02-tools", "f08-switch"]) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      for (const [tab, sel] of [["turns", "#turns .fd-scroll-x"], ["startup", "#startup .fd-scroll-x"], ["blocks", '[data-testid="block-rows"]']] as const) {
        await kcv.details(page, tab);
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

for (const [w, h] of [[390, 700], [1280, 720], [1500, 1000]] as const) {
  test(`AC-20 ui the last block row can be scrolled into view at ${w} x ${h} (#81)`, async ({ page, kcv }) => {
    await page.setViewportSize({ width: w, height: h });
    await kcv.open(page, kcv.id("f02-tools"));
    await kcv.details(page, "blocks");
    const last = page.locator('[data-testid="block-rows"] [data-block]').last();
    // Scroll with the mouse wheel, as a user does. A script could also scroll an overflow: hidden
    // box (scrollIntoView does), so it would not find this bug.
    // First the drawer, with the mouse over the window bar; then the list, with the mouse over it.
    const bar = (await page.getByTestId("window-bar").boundingBox())!;
    await page.mouse.move(bar.x + bar.width / 2, bar.y + 5);
    for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 400);
    await page.waitForTimeout(200);
    const box = (await page.getByTestId("block-rows").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, Math.min(box.y + 60, h - 10));
    for (let i = 0; i < 30; i++) await page.mouse.wheel(0, 400);
    await page.waitForTimeout(200);
    const hit = await last.evaluate((row) => {
      const b = row.getBoundingClientRect();
      const e = document.elementFromPoint(b.left + 20, b.top + b.height / 2);
      return { inWindow: b.bottom <= innerHeight + 0.5 && b.top >= 0, reachable: !!e && row.contains(e) };
    });
    expect(hit, `last row at ${w} x ${h}`).toEqual({ inWindow: true, reachable: true });
  });
}
