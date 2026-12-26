// Layout checks at the window widths of the layout audit: legend, icons, titles, pickers and turn labels (issues #16 to #20).
import type { Page } from "@playwright/test";
import { test, expect } from "./harness.js";
import { WIDTHS, size } from "./layout-helpers.js";

// 1320 and 1760 px put a legend column near its 260 px minimum.
for (const w of [...WIDTHS, 1320, 1760])
  test(`AC-26 ui long names in the window legend do not overlap their counts at ${w} px (#16)`, async ({ page, kcv }) => {
    await page.setViewportSize({ width: w, height: 900 });
    for (const f of ["f02-tools", "f03-subagent"]) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      await kcv.details(page, "blocks");
      const bad = await page.getByTestId("legend").evaluate((el) =>
        [...el.querySelectorAll(".legend-item")].flatMap((it) => {
          const name = it.querySelector(".type-badge")!.getBoundingClientRect();
          const n = it.querySelector(".n")!.getBoundingClientRect();
          return name.right > n.left + 0.5 ? [`${it.textContent} (${Math.round(name.right - n.left)} px)`] : [];
        }),
      );
      expect(bad, `${f} at ${w} px`).toEqual([]);
    }
  });

/** Type badges whose icon is squeezed or drawn over the text next to it. */
function squeezedIcons(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".type-badge")].flatMap((b) => {
      const icon = b.querySelector(".type-icon")!.getBoundingClientRect();
      if (icon.height === 0) return [];
      const svg = b.querySelector(".type-icon svg")!.getBoundingClientRect();
      const next = b.nextElementSibling?.getBoundingClientRect();
      const where = `${b.closest("[id]")?.id ?? "?"} "${b.parentElement!.textContent!.trim().slice(0, 30)}"`;
      if (icon.width + 0.5 < svg.width) return [`${where}: icon ${icon.width.toFixed(1)} px < svg ${svg.width} px`];
      if (next && next.width > 0 && Math.abs(next.top - svg.top) < svg.height && svg.right > next.left + 0.5) return [`${where}: icon over text by ${(svg.right - next.left).toFixed(1)} px`];
      return [];
    }),
  );
}

for (const w of WIDTHS)
  test(`AC-26 ui type icons keep their width and are not drawn over titles at ${w} px (#17)`, async ({ page, kcv }) => {
    await size(page, w);
    for (const f of ["f02-tools", "f03-subagent", "f09-secrets"]) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      for (const tab of ["startup", "blocks"] as const) {
        await kcv.details(page, tab);
        expect(await squeezedIcons(page), `${f} ${tab} at ${w} px`).toEqual([]);
      }
    }
  });

test("AC-20 ui the Open run button does not cover the title of a sub-agent row (#18)", async ({ page, kcv }) => {
  for (const w of [1280, 1440, 1920]) {
    await size(page, w);
    await page.goto("about:blank");
    await kcv.open(page, kcv.id("f03-subagent"));
    await kcv.details(page, "blocks");
    const rows = await page.getByTestId("block-rows").evaluate((el) =>
      [...el.querySelectorAll<HTMLElement>(".row .title")].flatMap((cell) => {
        const btn = cell.querySelector(".open-run");
        if (!btn) return [];
        const text = [...cell.querySelectorAll("*"), cell].flatMap((n) => [...n.childNodes]).find((n) => n.nodeType === 3 && n.textContent!.trim())!;
        const range = document.createRange();
        range.selectNodeContents(text);
        const r = range.getBoundingClientRect(), c = cell.getBoundingClientRect(), b = btn.getBoundingClientRect();
        // The text is painted up to the nearest box that clips it.
        let clip = text.parentElement!;
        while (getComputedStyle(clip).overflowX === "visible") clip = clip.parentElement!;
        const end = Math.min(r.right, clip.getBoundingClientRect().right);
        return [{ title: cell.getAttribute("title"), startCut: c.left - r.left, overButton: end - b.left }];
      }),
    );
    expect(rows.length, `sub-agent rows at ${w} px`).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.startCut, `${r.title} at ${w} px: start of the title is cut`).toBeLessThanOrEqual(0.5);
      expect(r.overButton, `${r.title} at ${w} px: title under the button`).toBeLessThanOrEqual(0.5);
      expect(r.title).toBeTruthy();
    }
  }
});

test("AC-20 ui every option of each filter picker can be seen and clicked (#19)", async ({ page, kcv }) => {
  for (const [w, h] of [[1280, 800], [1440, 900]] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const f of ["f02-tools", "f09-secrets"]) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      await kcv.details(page, "blocks");
      for (const n of ["type", "group", "status", "turn"]) {
        const pick = page.getByTestId(`filter-${n}`);
        await pick.locator("summary").click();
        await page.waitForTimeout(50);
        // An option that does not fit is reached by scrolling the list, so scroll each one into view first.
        const hidden = await pick.locator(".pick-list").evaluate((list) =>
          [...list.querySelectorAll("label")].flatMap((l) => {
            // Scroll the list only. scrollIntoView would also scroll the clipping column.
            if (l.offsetTop + l.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = l.offsetTop + l.offsetHeight - list.clientHeight;
            const b = l.getBoundingClientRect();
            const hit = document.elementFromPoint(b.left + 8, b.top + b.height / 2);
            return hit && l.contains(hit) ? [] : [l.textContent];
          }),
        );
        expect(hidden, `${f} ${n} at ${w} px`).toEqual([]);
        await page.keyboard.press("Escape");
      }
    }
  }
});

for (const w of [390, 1024, 1440, 1920])
  test(`AC-12 ui every turn label under Context over time is complete at ${w} px (#20)`, async ({ page, kcv }) => {
    await page.setViewportSize({ width: w, height: 1000 });
    for (const f of ["f01-single-turn", "f04-compaction", "f08-switch"]) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      const labels = (sel: string) =>
        page.locator(sel).first().evaluate((svg) => {
          const box = svg.getBoundingClientRect();
          const texts = [...svg.querySelectorAll("text")].filter((t) => /^T\d+$/.test(t.textContent ?? ""));
          return {
            n: texts.length,
            cut: texts.flatMap((t) => {
              const b = t.getBoundingClientRect();
              return b.left < box.left - 0.5 || b.right > box.right + 0.5 ? [`${t.textContent} ${Math.round(b.right - box.right)} px`] : [];
            }),
          };
        });
      const main = await labels('[data-testid="context-chart"] > svg');
      expect(main.n, `${f} at ${w} px: turn labels of the chart`).toBeGreaterThan(0);
      expect(main.cut, `${f} at ${w} px: chart`).toEqual([]);
      await kcv.details(page, "turns");
      const r = await labels('[data-testid="timeline"] svg');
      expect(r.n, `${f} at ${w} px: turn labels`).toBeGreaterThan(0);
      expect(r.cut, `${f} at ${w} px`).toEqual([]);
    }
  });
