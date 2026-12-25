// Layout audit: the DOM checks for sideways scroll, overlapping boxes and spilled text.
import type { Page } from "@playwright/test";
import { test, expect } from "./harness.js";
import { VIEWS, WIDTHS, size } from "./layout-helpers.js";

/** The DOM checks of the layout audit: sideways page scroll, in-flow siblings that overlap, and text that spills out of its box. */
function layoutFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const name = (e: Element): string => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}${typeof e.className === "string" && e.className ? `.${e.className.trim().split(/\s+/).join(".")}` : ""}`;
    const vis = (e: Element): boolean => {
      const s = getComputedStyle(e);
      if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) return false;
      const b = e.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && !e.closest(".sr-only") && !e.closest("details:not([open]) > .pick-list");
    };
    const all = [...document.querySelectorAll("body *")].filter((e) => !(e instanceof SVGElement) && vis(e));
    if (document.documentElement.scrollWidth > innerWidth) out.push(`page scrolls sideways by ${document.documentElement.scrollWidth - innerWidth} px`);
    for (const e of all) {
      const text = [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim());
      if (text && getComputedStyle(e).overflowX === "visible" && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2) out.push(`text spills out of ${name(e)}: "${e.textContent!.trim().slice(0, 30)}"`);
      const kids = [...e.children].filter((k) => !(k instanceof SVGElement) && vis(k) && !["absolute", "fixed"].includes(getComputedStyle(k).position));
      for (let i = 0; i < kids.length; i++)
        for (let j = i + 1; j < kids.length; j++) {
          const a = kids[i]!.getBoundingClientRect(), b = kids[j]!.getBoundingClientRect();
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) out.push(`${name(kids[i]!)} overlaps ${name(kids[j]!)} in ${name(e)}`);
        }
    }
    return out;
  });
}

for (const w of WIDTHS)
  test(`AC-26 ui no sideways page scroll, overlapping boxes or spilled text at ${w} px`, async ({ page, kcv }) => {
    await size(page, w);
    await page.goto(kcv.url);
    await expect(page.getByTestId("picker")).toBeVisible();
    expect(await layoutFaults(page), `session list at ${w} px`).toEqual([]);
    for (const f of VIEWS) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      expect(await layoutFaults(page), `${f} at ${w} px`).toEqual([]);
    }
    for (const n of ["type", "group", "status", "turn"]) {
      await page.getByTestId(`filter-${n}`).locator("summary").click();
      expect(await layoutFaults(page), `f09 ${n} picker at ${w} px`).toEqual([]);
      await page.keyboard.press("Escape");
    }
    await page.getByTestId("open-picker").click();
    expect(await layoutFaults(page), `session dialog at ${w} px`).toEqual([]);
    await page.keyboard.press("Escape");
    await page.locator("[data-block]").first().click();
    await expect(page.locator(".drawer")).toBeVisible();
    expect(await layoutFaults(page), `drill-down at ${w} px`).toEqual([]);
  });
