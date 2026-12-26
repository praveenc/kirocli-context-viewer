// Layout checks at the window widths of the layout audit: sideways scroll and panel fit (issues #13 to #15).
import { test, expect } from "./harness.js";
import { VIEWS, WIDTHS, sideways, size } from "./layout-helpers.js";

for (const w of WIDTHS)
  test(`AC-07 ui hidden provenance text does not make the page scroll sideways at ${w} px (#13)`, async ({ page, kcv }) => {
    await size(page, w);
    await page.goto(kcv.url);
    await expect(page.getByTestId("picker")).toBeVisible();
    expect(await sideways(page), `session list at ${w} px`).toBe(0);
    for (const f of VIEWS) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      expect(await sideways(page), `${f} at ${w} px`).toBe(0);
      await kcv.details(page, "blocks");
      expect(await sideways(page), `${f} blocks at ${w} px`).toBe(0);
    }
    // Screen readers get the word.
    await expect(page.locator(".prov .sr-only").first()).toHaveText(/^(reported|derived|estimated)$/);
  });

test("AC-20 ui at 768 px every panel fits in the window and the block table scrolls in its panel (#14)", async ({ page, kcv }) => {
  await size(page, 768);
  for (const f of ["f02-tools", "f03-subagent"]) {
    await page.goto("about:blank");
    await kcv.open(page, kcv.id(f));
    await kcv.details(page, "blocks");
    const wide = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("section.panel")].filter((p) => p.getBoundingClientRect().right > innerWidth + 1).map((p) => p.id || p.className),
    );
    expect(wide, `${f}: panels wider than the window`).toEqual([]);
    for (const sel of ['[data-testid="window-bar"]', ".legend", ".panel-head .seg"]) {
      const right = await page.locator(sel).first().evaluate((e) => e.getBoundingClientRect().right);
      expect(right, `${f}: ${sel}`).toBeLessThanOrEqual(768);
    }
    const rows = page.getByTestId("block-rows");
    const r = await rows.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth, right: e.getBoundingClientRect().right }));
    expect(r.right).toBeLessThanOrEqual(768);
    expect(r.sw, "the block table scrolls inside its panel").toBeGreaterThan(r.cw);
  }
  // The session list fits too. Its table scrolls inside the list when it is wider.
  await page.goto(kcv.url);
  const list = await page.locator(".sessions-scroll").evaluate((e) => ({ right: e.getBoundingClientRect().right, sw: e.scrollWidth, cw: e.clientWidth }));
  expect(list.right).toBeLessThanOrEqual(768);
  expect(await sideways(page)).toBe(0);
});

test("AC-20 ui at 1024 px no two cards or panels overlap and the blocks table keeps room for its rows (#15)", async ({ page, kcv }) => {
  await size(page, 1024);
  const overlaps = (sel: string) =>
    page.locator(sel).evaluateAll((els) => {
      const box = els.map((p) => ({ id: p.id, b: p.getBoundingClientRect() }));
      return box.flatMap((x, i) => box.slice(i + 1).flatMap((y) => (Math.min(x.b.right, y.b.right) - Math.max(x.b.left, y.b.left) > 1 && Math.min(x.b.bottom, y.b.bottom) - Math.max(x.b.top, y.b.top) > 1 ? [`${x.id} x ${y.id}`] : [])));
    });
  for (const f of VIEWS) {
    await page.goto("about:blank");
    await kcv.open(page, kcv.id(f));
    expect(await overlaps(".dashboard section.card"), f).toEqual([]);
    for (const tab of ["blocks", "turns"] as const) {
      await kcv.details(page, tab);
      expect(await overlaps(".details-drawer section.panel"), `${f} ${tab}`).toEqual([]);
    }
    await kcv.details(page, "blocks");
    const h = await page.getByTestId("block-rows").evaluate((e) => e.clientHeight);
    expect(h, `${f}: room for rows`).toBeGreaterThanOrEqual(260);
    expect(h, `${f}: the rows scroll inside the panel`).toBeLessThanOrEqual(768);
  }
});
