// Layout checks at the window widths of the layout audit: sideways scroll and panel fit (issues #13 to #15).
import { test, expect } from "./harness.js";
import { VIEWS, WIDTHS, sideways, size } from "./layout-helpers.js";

for (const w of [390, 768, ...WIDTHS])
  test(`AC-26 ui no session makes the page scroll sideways at ${w} px, and every card fits (#13, #14)`, async ({ page, kcv }) => {
    await size(page, w);
    await page.goto(kcv.url);
    await expect(page.getByTestId("picker")).toBeVisible();
    expect(await sideways(page), `session list at ${w} px`).toBe(0);
    for (const f of VIEWS) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      await kcv.expand(page, "findings");
      await kcv.expand(page, "breakdown");
      expect(await sideways(page), `${f} at ${w} px`).toBe(0);
      const wide = await page.locator(".card, .kpis, .legend, .seg").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className));
      expect(wide, `${f} at ${w} px`).toEqual([]);
    }
  });

test("AC-26 ui the header stays in reach, and the inspector starts below it (#15)", async ({ page, kcv }) => {
  for (const w of WIDTHS) {
    await size(page, w);
    await page.goto("about:blank");
    await kcv.open(page, kcv.id("f02-tools"));
    await page.evaluate(() => scrollTo(0, 600));
    await page.getByTestId("table-row").first().click();
    const head = (await page.locator("header").boundingBox())!;
    expect(head.y, `${w} px`).toBe(0);
    await expect.poll(async () => (await page.getByTestId("inspector").boundingBox())!.x + (await page.getByTestId("inspector").boundingBox())!.width).toBeCloseTo(w, 0);
    expect((await page.getByTestId("inspector").boundingBox())!.y).toBeGreaterThanOrEqual(head.height - 1);
    await page.getByTestId("number-style").getByRole("button").first().click();
  }
});
