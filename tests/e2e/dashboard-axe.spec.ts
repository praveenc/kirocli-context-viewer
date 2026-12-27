// The colors and the accessibility check of the dashboard and its inspector views on the sample session.
import { test as base, expect, type Kcv } from "./harness.js";
import { SAMPLE_ID, writeSampleSessions } from "../helpers/sample-session.js";

const test = base.extend<{ sample: Kcv }>({
  sample: async ({ kcv }, use) => {
    writeSampleSessions(kcv.home);
    await use(kcv);
  },
});
test.use({ viewport: { width: 1440, height: 1000 } });

for (const colorScheme of ["light", "dark"] as const)
  test(`AC-26 ui red is only on failures, the logos, high findings and the heaviest part, and every view passes axe in ${colorScheme} mode`, async ({ page, sample }) => {
    const { default: AxeBuilder } = await import("@axe-core/playwright");
    await page.emulateMedia({ colorScheme });
    await sample.open(page, SAMPLE_ID);
    const reds = () =>
      page.evaluate(() => {
        const red = (c: string): boolean => {
          const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?/.exec(c);
          if (!m || m[4] === "0") return false;
          const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
          return r > 150 && r - g > 90 && r - b > 90 && Math.abs(g - b) < 45;
        };
        const allowed = ".logo, .model-icon, .bad, .ico-f, .sev, .reset, [data-kind=failed], [data-status=failed], .heavy-label, .heavy, [style*=light-dark], .crumb, .chev";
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
    await sample.expand(page, "findings");
    await sample.expand(page, "breakdown");
    await sample.showAll(page);
    expect(await reds()).toEqual([]);
    await axe("dashboard");
    const call = await page.locator('[data-testid="table-row"]').filter({ hasText: "npm test" }).first().getAttribute("data-block");
    const steering = await page.locator('[data-testid="table-row"]').filter({ hasText: "coding-standards" }).first().getAttribute("data-block");
    for (const path of ["r/8", "t/2", "p/Tool%20schemas", "c/8/Tool%20output", "f/unused", "f/failed", "f/credits", `b/${encodeURIComponent(call!)}`, `b/${encodeURIComponent(steering!)}`, "b/skillsIndex%3Aindex", "b/unattributed%3Asteering"]) {
      await page.evaluate((h) => (location.hash = h), `#/s/${SAMPLE_ID}/${path}`);
      await expect(page.getByTestId("inspector")).toHaveAttribute("data-open", "true");
      await expect(page.getByTestId("inspector")).not.toContainText("Loading…");
      await expect(page.getByTestId("inspector")).not.toContainText("Not in this session");
      expect(await reds(), path).toEqual([]);
      await axe(path);
    }
  });
