// Layout checks at the window widths of the layout audit (issues #13 to #21).
import type { Locator, Page } from "@playwright/test";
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

// 1320 and 1760 px put a legend column near its 260 px minimum.
for (const w of [...WIDTHS, 1320, 1760])
  test(`AC-26 ui long names in the window legend do not overlap their counts at ${w} px (#16)`, async ({ page, kcv }) => {
    await page.setViewportSize({ width: w, height: 900 });
    for (const f of ["f02-tools", "f03-subagent"]) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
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
      expect(await squeezedIcons(page), `${f} at ${w} px`).toEqual([]);
    }
    // The drill-down of a block.
    await page.locator("[data-block]").first().click();
    await expect(page.locator(".drawer")).toBeVisible();
    expect(await squeezedIcons(page), `drill-down at ${w} px`).toEqual([]);
    await page.keyboard.press("Escape");
  });

test("AC-20 ui the Open run button does not cover the title of a sub-agent row (#18)", async ({ page, kcv }) => {
  for (const w of [1280, 1440, 1920]) {
    await size(page, w);
    await page.goto("about:blank");
    await kcv.open(page, kcv.id("f03-subagent"));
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

for (const w of [1024, 1440, 1920])
  test(`AC-12 ui every turn label under Context over time is complete at ${w} px (#20)`, async ({ page, kcv }) => {
    await page.setViewportSize({ width: w, height: 1000 });
    for (const f of ["f01-single-turn", "f04-compaction", "f08-switch"]) {
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      const r = await page.getByTestId("timeline").locator("svg").evaluate((svg) => {
        const box = svg.getBoundingClientRect();
        const labels = [...svg.querySelectorAll("text")].filter((t) => /^T\d+$/.test(t.textContent ?? ""));
        return {
          n: labels.length,
          cut: labels.flatMap((t) => {
            const b = t.getBoundingClientRect();
            return b.left < box.left - 0.5 || b.right > box.right + 0.5 ? [`${t.textContent} ${Math.round(b.right - box.right)} px`] : [];
          }),
        };
      });
      expect(r.n, `${f} at ${w} px: turn labels`).toBeGreaterThan(0);
      expect(r.cut, `${f} at ${w} px`).toEqual([]);
    }
  });

/**
 * How dark the inner edge of a scroll box is with its content hidden: 0 is the panel color.
 * A shadow there is the cue that more columns are hidden on that side.
 */
async function edgeShade(page: Page, box: Locator, side: "left" | "right"): Promise<number> {
  await box.evaluate((e) => {
    for (const c of e.children) (c as HTMLElement).style.visibility = "hidden";
  });
  await box.scrollIntoViewIfNeeded();
  const b = (await box.boundingBox())!;
  const vh = page.viewportSize()!.height;
  const mid = (Math.max(b.y, 0) + Math.min(b.y + b.height, vh)) / 2;
  const png = await page.screenshot({ clip: { x: side === "right" ? b.x + b.width - 6 : b.x + 1, y: mid - 10, width: 5, height: 20 } });
  await box.evaluate((e) => {
    for (const c of e.children) (c as HTMLElement).style.visibility = "";
  });
  return page.evaluate(async (data) => {
    const img = new Image();
    await new Promise((ok) => ((img.onload = ok), (img.src = `data:image/png;base64,${data}`)));
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 255 - (d[i]! + d[i + 1]! + d[i + 2]!) / 3;
    return sum / (d.length / 4);
  }, png.toString("base64"));
}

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
