// Helpers shared by the layout-*.spec.ts files (issues #13 to #21).
import type { Locator, Page } from "@playwright/test";

export const WIDTHS = [1024, 1280, 1440, 1920];
export const HEIGHT: Record<number, number> = { 1024: 768, 1280: 800, 1440: 900, 1920: 1080 };
export const VIEWS = ["f01-single-turn", "f02-tools", "f03-subagent", "f04-compaction", "f06-first-turn", "f07-drift", "f08-switch", "f09-secrets"];

export async function size(page: Page, w: number): Promise<void> {
  await page.setViewportSize({ width: w, height: HEIGHT[w] ?? 844 });
}

/** How far the page scrolls sideways, in px. */
export function sideways(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
}

/**
 * How dark the inner edge of a scroll box is with its content hidden: 0 is the panel color.
 * A shadow there is the cue that more columns are hidden on that side.
 */
export async function edgeShade(page: Page, box: Locator, side: "left" | "right"): Promise<number> {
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

