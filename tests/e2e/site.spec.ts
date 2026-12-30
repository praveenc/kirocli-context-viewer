// The landing page in site/ (D-143), served as GitHub Pages serves it: from files, under a path.
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { REPO } from "../helpers/live-writer.js";

const URL_ = "http://site.test/kirocli-context-viewer/";
const TYPES: Record<string, string> = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2" };

/** Serves site/ without a server. Returns the requests that nothing answered. */
async function open(page: Page): Promise<string[]> {
  const missing: string[] = [];
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    const file = url.startsWith(URL_) ? new URL(url).pathname.slice(new URL(URL_).pathname.length) || "index.html" : null;
    const body = file === null ? null : await readFile(join(REPO, "site", file)).catch(() => null);
    if (body === null) {
      missing.push(url);
      return route.abort();
    }
    return route.fulfill({ body, contentType: TYPES[extname(file!)] ?? "application/octet-stream" });
  });
  await page.goto(URL_);
  return missing;
}
const slider = (page: Page) => page.getByRole("slider");

for (const width of [1360, 390])
  test(`AC-26 the landing page has no accessibility violation and no sideways scroll at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
    const missing = await open(page);
    for (const s of await page.locator(".questions summary").all()) await s.click();
    for (const scheme of ["light", "dark"]) {
      if (scheme === "dark") await page.getByRole("button", { name: "Switch to dark mode" }).click();
      for (const view of ["Table", "Waterfall"]) {
        await page.getByRole("button", { name: view, exact: true }).click();
        const r = await new AxeBuilder({ page }).analyze();
        expect(r.violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${scheme} ${view}`).toEqual([]);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    expect(missing).toEqual([]);
  });

test("AC-26 the landing page replay plays by itself once, pauses, and follows the slider", async ({ page }) => {
  await open(page);
  await page.locator("#replay").scrollIntoViewIfNeeded();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^Request [2-9] /);
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();
  await slider(page).press("End");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "Request 23 of 23, 27.4 percent of the window used");
  await expect(page.locator("#tokens")).toHaveText("54,742");
  await slider(page).press("Home");
  await expect(page.locator("#used")).toHaveText("9.0%");
  await expect(page.locator("#fixes li:visible")).toHaveCount(0);
  // The chart follows too: its last value, the labels of the jumps so far and the current request.
  await expect(page.locator("#latest")).toHaveText("9.0%");
  await expect(page.locator(".jump:visible")).toHaveCount(0);
  await slider(page).fill("20");
  await expect(page.locator("#latest")).toHaveText("27.3%");
  await expect(page.locator(".jump:visible b")).toHaveText(["+1.5k", "+1.6k", "+30.0k"]);
  await expect(page.locator("#requests .now")).toHaveText("20");
});

test("AC-26 the landing page follows the system theme, and keeps the visitor's choice after a reload", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await open(page);
  // With reduced motion the replay does not start.
  await expect(slider(page)).toHaveValue("20");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(15, 36, 56)");
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await page.reload();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(251, 250, 255)");
  await expect(page.getByRole("button", { name: "Switch to dark mode" })).toBeVisible();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("AC-26 the landing page shows its content and hides the controls that need JavaScript", async ({ page }) => {
    await open(page);
    await expect(page.locator("#used")).toHaveText("27.3%");
    await expect(page.locator(".needs-js:visible")).toHaveCount(0);
    await page.locator("#turns").getByText("Check how other apps do it.").first().click();
    await expect(page.getByText("Request 4", { exact: false }).first()).toBeVisible();
  });
});
