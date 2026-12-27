// Layout checks at the window widths of the layout audit: the labels of the chart and names next to numbers (issues #16 and #20).
import { test, expect } from "./harness.js";
import { WIDTHS, size } from "./layout-helpers.js";

for (const w of [390, ...WIDTHS])
  test(`AC-12 ui every label of the chart is inside it, and no two turn labels or jump labels overlap, at ${w} px (#20)`, async ({ page, kcv }) => {
    await size(page, w);
    for (const f of ["f01-single-turn", "f02-tools", "f04-compaction", "f08-switch"]) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      const r = await page.getByTestId("plot").evaluate((svg) => {
        const box = svg.getBoundingClientRect();
        const boxes = (sel: string) => [...svg.querySelectorAll(sel)].map((t) => ({ t: t.textContent!, b: t.getBoundingClientRect() }));
        const hit = (list: { t: string; b: DOMRect }[]) => list.flatMap((x, i) => list.slice(i + 1).filter((y) => Math.min(x.b.right, y.b.right) - Math.max(x.b.left, y.b.left) > 1 && Math.min(x.b.bottom, y.b.bottom) - Math.max(x.b.top, y.b.top) > 3).map((y) => `${x.t} x ${y.t}`));
        return { turns: boxes("text.turn").length, cut: boxes("text").filter(({ b }) => b.left < box.left - 0.5 || b.right > box.right + 0.5).map((x) => x.t), hits: [...hit(boxes("text.turn")), ...hit(boxes("text.lab"))] };
      });
      expect(r.turns, `${f} at ${w} px`).toBeGreaterThan(0);
      expect(r.cut, `${f} at ${w} px: cut off`).toEqual([]);
      expect(r.hits, `${f} at ${w} px: overlap`).toEqual([]);
    }
  });

for (const w of WIDTHS)
  test(`AC-26 ui long names in the table and the turns do not cover their numbers at ${w} px (#16)`, async ({ page, kcv }) => {
    await size(page, w);
    for (const f of ["f02-tools", "f03-subagent", "f09-secrets"]) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      await kcv.showAll(page);
      for (const row of await page.getByTestId("turn-row").all()) await row.getByRole("button").first().click();
      const bad = await page.evaluate(() => {
        const pairs: [string, string, string][] = [["[data-testid=table-row]", ".nm", "td:nth-child(4)"], ["[data-testid=request-item]", ".n", ".v"], ["[data-testid=turn-row]", ".tp", ".r"]];
        return pairs.flatMap(([row, name, next]) => [...document.querySelectorAll(row)].filter((r) => r.querySelector(name)!.getBoundingClientRect().right > r.querySelector(next)!.getBoundingClientRect().left + 0.5).map((r) => `${row} ${r.textContent!.slice(0, 40)}`));
      });
      expect(bad, `${f} at ${w} px`).toEqual([]);
    }
  });
