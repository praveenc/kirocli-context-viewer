// Layout checks at the window widths of the layout audit (issues #13 to #21).
import type { Page } from "@playwright/test";
import { test, expect } from "./harness.js";

const WIDTHS = [1024, 1280, 1440, 1920];
const HEIGHT: Record<number, number> = { 1024: 768, 1280: 800, 1440: 900, 1920: 1080 };
const VIEWS = ["f01-single-turn", "f02-tools", "f03-subagent", "f04-compaction", "f06-first-turn", "f07-drift", "f08-switch", "f09-secrets"];

async function size(page: Page, w: number): Promise<void> {
  await page.setViewportSize({ width: w, height: HEIGHT[w]! });
}

/** How far the page scrolls sideways, in px. */
function sideways(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
}

test("AC-07 ui hidden provenance text does not make the page scroll sideways (#13)", async ({ page, kcv }) => {
  test.setTimeout(120_000);
  for (const w of WIDTHS) {
    await size(page, w);
    await page.goto(kcv.url);
    await expect(page.getByTestId("picker")).toBeVisible();
    expect(await sideways(page), `session list at ${w} px`).toBe(0);
    for (const f of VIEWS) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      expect(await sideways(page), `${f} at ${w} px`).toBe(0);
    }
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
