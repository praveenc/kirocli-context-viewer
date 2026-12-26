// The colors and the accessibility check of the dashboard and its inspector views on the sample session.
import type { Page } from "@playwright/test";
import { test as base, expect, type Kcv } from "./harness.js";
import { SAMPLE_ID, writeSampleSessions } from "../helpers/sample-session.js";

const test = base.extend<{ sample: Kcv }>({
  sample: async ({ kcv }, use) => {
    writeSampleSessions(kcv.home);
    await use(kcv);
  },
});
test.use({ viewport: { width: 1440, height: 1000 } });

const inspector = (page: Page) => page.getByTestId("inspector");
const row = (page: Page, key: string) => page.locator(`[data-testid="consumer"][data-key="${key}"]`);
/** Group the list by item: it opens by block type (D-116). */
const byItem = (page: Page) => page.getByRole("button", { name: "Item", exact: true }).click();

for (const colorScheme of ["light", "dark"] as const)
  test(`AC-26 ui red is only on failures, the biggest jump and the heaviest part, and every view passes axe in ${colorScheme} mode`, async ({ page, sample }) => {
    const { default: AxeBuilder } = await import("@axe-core/playwright");
    await page.emulateMedia({ colorScheme });
    await sample.open(page, SAMPLE_ID);
    await byItem(page);
    const reds = () =>
      page.evaluate(() => {
        const red = (c: string): boolean => {
          const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?/.exec(c);
          if (!m || m[4] === "0") return false;
          const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
          return r > 150 && r - g > 90 && r - b > 90 && Math.abs(g - b) < 45;
        };
        const allowed = ".figure-value.bad, .bar-fill.big, .jump-label, .mark, .chart-keys, .wasted, .consumer-hint.warn, .reason, .status.bad, .badge.failed, .badge.denied, .heavy-label, .heavy";
        return [...document.querySelectorAll("body *")].filter((e) => {
          const s = getComputedStyle(e);
          const svg = e instanceof SVGElement;
          return (red(s.backgroundColor) || (!svg && red(s.color)) || (svg && (red(s.fill) || red(s.stroke)))) && !e.closest(allowed);
        }).map((e) => `${e.tagName} ${e.getAttribute("class")}`);
      });
    const axe = async (where: string) => {
      const r = await new AxeBuilder({ page }).analyze();
      expect(r.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), where).toEqual([]);
    };
    await page.getByRole("button", { name: /^Show all/ }).click();
    expect(await reds()).toEqual([]);
    await axe("dashboard");
    const n = await page.getByTestId("consumer").count();
    for (const key of ["call:execute_bash npm test -- --verbose", "failed:remote_web_search", "unattributed", "hook:eslint-PostToolUse", "skill:frontend-design", "specs:mcp"]) {
      await row(page, key).getByRole("button").click();
      await expect(inspector(page)).not.toContainText("Loading…");
      expect(await reds(), key).toEqual([]);
      await axe(key);
    }
    expect(n).toBeGreaterThan(15);
  });
