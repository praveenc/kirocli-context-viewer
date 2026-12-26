// The accessibility check of the dashboard and each drawer tab, in both color schemes.
import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./harness.js";

for (const f of ["f02-tools", "f03-subagent", "f04-compaction"])
  test(`AC-26 the page has no critical accessibility violation in ${f}`, async ({ page, kcv }) => {
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto("about:blank");
      await kcv.open(page, kcv.id(f));
      const check = async (where: string) => {
        const r = await new AxeBuilder({ page }).analyze();
        const bad = r.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
        expect(bad.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${f} ${where} ${colorScheme}`).toEqual([]);
      };
      await check("dashboard");
      for (const tab of ["startup", "activity", "blocks", "turns", "about"] as const) {
        await kcv.details(page, tab);
        await check(tab);
      }
    }
  });
