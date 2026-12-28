import type { Page } from "@playwright/test";
import { test, expect } from "./harness.js";

// Every token and character count of a block carries its provenance (NFR-R1): a "~" on an estimate, the
// word in a tooltip, a mark in the blocks table, and one legend in the footer (D-01).

const used = (page: Page) => page.getByTestId("figure-used");

test("AC-07 ui the headline is Kiro CLI's figure, and an estimate after a compaction", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f04-compaction"));
  await expect(used(page)).toContainText("9.6%");
  await expect(used(page)).not.toContainText("~96");

  // A live copy stopped right after the summarization tombstone: kiro-cli has no figure yet.
  const w = kcv.writer("f04-compaction");
  for (;;) {
    const l = await w.next();
    if (!l || l.includes('"type":"tombstone"')) break;
  }
  await kcv.open(page, w.sessionId);
  await expect(used(page).locator(".d")).toHaveText(/^~/);
  // The placeholder 20 keeps it estimated.
  await w.next();
  await w.next();
  await page.waitForTimeout(500);
  await expect(used(page)).not.toContainText("20.0%");
  await expect(used(page).locator(".d")).toHaveText(/^~/);
});

test("AC-07 ui every block count has a provenance, an estimate starts with ~, and one legend explains it", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await kcv.showAll(page);
  await page.getByTestId("table-row").first().click();
  const counts = await page.locator(".tok").evaluateAll((els) => els.map((e) => ({ p: e.getAttribute("data-provenance"), tilde: e.textContent!.startsWith("~"), tip: e.getAttribute("data-tip") ?? "" })));
  expect(counts.length).toBeGreaterThan(20);
  for (const c of counts) {
    expect(c.p).toMatch(/^(reported|derived|estimated)$/);
    expect(c.tilde).toBe(c.p === "estimated");
    expect(c.tip.toLowerCase().startsWith(`${c.p}:`)).toBe(true);
  }
  expect(new Set(counts.map((c) => c.p)).size).toBeGreaterThan(1);
  // The mark in each row has the word for screen readers. Read at one moment: the table adds and drops rows as it scrolls.
  const marks = await page.getByTestId("table-row").evaluateAll((rows) => rows.map((r) => r.querySelector(".pv")?.getAttribute("aria-label") ?? ""));
  expect(marks.length).toBeGreaterThan(0);
  for (const m of marks) expect(m).toMatch(/^(reported|derived|estimated)$/);
  const legend = page.getByTestId("provenance-legend");
  await expect(legend).toHaveCount(1);
  for (const word of ["Reported", "Derived", "Estimated"]) await expect(legend).toContainText(word);
});
