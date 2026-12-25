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
    }
    // Screen readers still get the full word of a compact tag.
    await expect(page.locator(".prov .sr-only").first()).toHaveText(/^(reported|derived|estimated)$/);
  });

test("AC-20 ui at 1024 px every panel fits in the window and the block table scrolls in its panel (#14)", async ({ page, kcv }) => {
  await size(page, 1024);
  for (const f of ["f02-tools", "f03-subagent"]) {
    await page.goto("about:blank");
    await kcv.open(page, kcv.id(f));
    const wide = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("section.panel")].filter((p) => p.getBoundingClientRect().right > innerWidth + 1).map((p) => p.id || p.className),
    );
    expect(wide, `${f}: panels wider than the window`).toEqual([]);
    for (const sel of ['[data-testid="window-bar"]', ".legend", ".panel-head .seg", "#top .top-list"]) {
      const right = await page.locator(sel).first().evaluate((e) => e.getBoundingClientRect().right);
      expect(right, `${f}: ${sel}`).toBeLessThanOrEqual(1024);
    }
    const rows = page.getByTestId("block-rows");
    const r = await rows.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth, right: e.getBoundingClientRect().right }));
    expect(r.right).toBeLessThanOrEqual(1024);
    expect(r.sw, "the block table scrolls inside its panel").toBeGreaterThan(r.cw);
  }
  // The session list fits too. Its table scrolls inside the list when it is wider.
  await page.goto(kcv.url);
  const list = await page.locator(".sessions-scroll").evaluate((e) => ({ right: e.getBoundingClientRect().right, sw: e.scrollWidth, cw: e.clientWidth }));
  expect(list.right).toBeLessThanOrEqual(1024);
  expect(await sideways(page)).toBe(0);
});

test("AC-20 ui at 1024 px no two panels overlap and each panel shows its body (#15)", async ({ page, kcv }) => {
  await size(page, 1024);
  for (const f of VIEWS) {
    await page.goto("about:blank");
    await kcv.open(page, kcv.id(f));
    const r = await page.evaluate(() => {
      const panels = [...document.querySelectorAll<HTMLElement>(".main section.panel")];
      const box = panels.map((p) => ({ id: p.id, b: p.getBoundingClientRect(), cut: p.id !== "blocks" && p.scrollHeight > p.clientHeight + 2 }));
      const overlaps: string[] = [];
      for (let i = 0; i < box.length; i++)
        for (let j = i + 1; j < box.length; j++) {
          const a = box[i]!.b, c = box[j]!.b;
          if (Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1) overlaps.push(`${box[i]!.id} x ${box[j]!.id}`);
        }
      const blocks = document.querySelector<HTMLElement>("#blocks")!.getBoundingClientRect().height;
      return { overlaps, cut: box.filter((x) => x.cut).map((x) => x.id), blocks };
    });
    expect(r.overlaps, `${f}: overlapping panels`).toEqual([]);
    expect(r.cut, `${f}: panels that hide their body`).toEqual([]);
    expect(r.blocks, `${f}: the Blocks panel keeps room for rows`).toBeGreaterThanOrEqual(320);
    expect(r.blocks, `${f}: the block rows scroll inside the panel`).toBeLessThanOrEqual(768);
    // The filter bar of the Blocks panel stays inside that panel.
    const bar = await page.locator("#blocks .filters").evaluate((e) => {
      const a = e.getBoundingClientRect(), p = e.closest("section")!.getBoundingClientRect();
      return a.top >= p.top && a.bottom <= p.bottom;
    });
    expect(bar, `${f}: filter bar inside Blocks`).toBe(true);
  }
});
