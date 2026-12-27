// Layout audit: the DOM checks for sideways scroll, overlapping boxes and spilled text.
// layout-audit.spec.ts and layout-audit-wide.spec.ts run it, so two CI shards can share the widths.
import type { Page } from "@playwright/test";
import { expect, type Kcv } from "./harness.js";
import { VIEWS, size } from "./layout-helpers.js";

/** The DOM checks of the layout audit: sideways page scroll, in-flow siblings that overlap, and text that spills out of its box. */
function layoutFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const name = (e: Element): string => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}${typeof e.className === "string" && e.className ? `.${e.className.trim().split(/\s+/).join(".")}` : ""}`;
    const vis = (e: Element): boolean => {
      const s = getComputedStyle(e);
      if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) return false;
      const b = e.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && !e.closest("[inert]");
    };
    const all = [...document.querySelectorAll("body *")].filter((e) => !(e instanceof SVGElement) && vis(e));
    if (document.documentElement.scrollWidth > innerWidth) out.push(`page scrolls sideways by ${document.documentElement.scrollWidth - innerWidth} px`);
    for (const e of all) {
      const text = [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim());
      if (text && getComputedStyle(e).overflowX === "visible" && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2) out.push(`text spills out of ${name(e)}: "${e.textContent!.trim().slice(0, 30)}"`);
      // The header and the inspector stay in place over the page by design. The box of an inline text on two lines covers both, so it says nothing.
      const kids = [...e.children].filter((k) => !(k instanceof SVGElement) && k.tagName !== "COLGROUP" && vis(k) && !["absolute", "fixed", "sticky"].includes(getComputedStyle(k).position) && !(getComputedStyle(k).display === "inline" && k.getClientRects().length > 1));
      for (let i = 0; i < kids.length; i++)
        for (let j = i + 1; j < kids.length; j++) {
          const a = kids[i]!.getBoundingClientRect(), b = kids[j]!.getBoundingClientRect();
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) out.push(`${name(kids[i]!)} overlaps ${name(kids[j]!)} in ${name(e)}`);
        }
    }
    return out;
  });
}

/** Every session, card, panel view, dialog and inspector view at one window width. */
export async function auditLayout(page: Page, kcv: Kcv, w: number): Promise<void> {
  await size(page, w);
  await page.goto(kcv.url);
  await expect(page.getByTestId("picker")).toBeVisible();
  expect(await layoutFaults(page), `session list at ${w} px`).toEqual([]);
  for (const f of VIEWS) {
    await page.goto("about:blank");
    await kcv.open(page, kcv.id(f));
    expect(await layoutFaults(page), `${f} at ${w} px`).toEqual([]);
    await kcv.expand(page, "findings");
    await kcv.expand(page, "breakdown");
    await kcv.showAll(page);
    for (const row of await page.getByTestId("turn-row").all()) await row.getByRole("button").first().click();
    expect(await layoutFaults(page), `${f} with every card and turn open at ${w} px`).toEqual([]);
    await page.getByRole("button", { name: "Turn × part" }).click();
    await page.getByRole("group", { name: "Group the blocks by" }).getByRole("button", { name: "Turn" }).click();
    expect(await layoutFaults(page), `${f} matrix and groups at ${w} px`).toEqual([]);
  }
  await page.getByTestId("open-picker").click();
  expect(await layoutFaults(page), `session dialog at ${w} px`).toEqual([]);
  await page.keyboard.press("Escape");
  const id = kcv.id("f09-secrets");
  const ids = await page.getByTestId("table-row").evaluateAll((els) => els.slice(0, 5).map((e) => e.getAttribute("data-block")!));
  for (const path of ["r/0", "r/1", "t/1", "p/Steering", "f/unused", "f/failed", "f/credits", ...ids.map((b) => `b/${encodeURIComponent(b)}`)]) {
    await page.evaluate((h) => (location.hash = h), `#/s/${id}/${path}`);
    await expect(page.getByTestId("inspector")).toHaveAttribute("data-open", "true");
    await expect(page.getByTestId("inspector")).not.toContainText("Loading…");
    expect(await layoutFaults(page), `inspector ${path} at ${w} px`).toEqual([]);
  }
}
