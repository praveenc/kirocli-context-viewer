import { test, expect } from "./harness.js";

// Review finding 3: every number in the main view shows its provenance (NFR-R1). The headline
// percentage is kiro-cli's figure (reported, D-01) when known, and the viewer's estimate otherwise.

test("AC-07 ui the headline percentage is reported when kiro-cli wrote it and estimated after a compaction", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f04-compaction"));
  await expect(page.getByTestId("usage-pct")).toHaveText("9.60%");
  await expect(page.getByTestId("usage-prov").locator("[data-provenance]")).toHaveAttribute("data-provenance", "reported");
  await expect(page.getByTestId("window-bar")).toHaveAttribute("aria-label", /reported/);

  // A live copy stopped right after the summarization tombstone: kiro-cli has no figure yet.
  const w = kcv.writer("f04-compaction");
  for (;;) {
    const l = await w.next();
    if (!l || l.includes('"type":"tombstone"')) break;
  }
  await kcv.open(page, w.sessionId);
  await expect(page.getByTestId("usage-prov").locator("[data-provenance]")).toHaveAttribute("data-provenance", "estimated");
  await expect(page.getByTestId("window-bar")).toHaveAttribute("aria-label", /estimated/);
  // The placeholder 20 keeps it estimated.
  await w.next();
  await w.next();
  await page.waitForTimeout(500);
  await expect(page.getByTestId("usage-pct")).not.toHaveText("20.00%");
  await expect(page.getByTestId("usage-prov").locator("[data-provenance]")).toHaveAttribute("data-provenance", "estimated");
});

test("AC-07 ui every number in the window, legend, credits, turns, list and rankings has a provenance tag", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  const legend = page.locator(".legend-item");
  await expect(legend.first()).toBeVisible();
  for (const it of await legend.all()) await expect(it.locator("[data-provenance]")).toHaveCount(1);
  const credits = page.getByTestId("credits").locator(".kv .v");
  for (const c of await credits.all()) {
    const unknown = (await c.innerText()).includes("unknown");
    await expect(c.locator("[data-provenance]")).toHaveCount(unknown ? 0 : 1);
  }
  for (const r of await page.getByTestId("turn-row").all()) {
    for (const col of ["requests", "context", "approval"]) await expect(r.locator(`[data-col="${col}"] [data-provenance]`)).toHaveCount(1);
    const credit = r.locator('[data-col="credits"]');
    if ((await credit.innerText()).includes("unknown")) await expect(credit.locator("[data-provenance]")).toHaveCount(0);
    else await expect(credit.locator("[data-provenance]")).toHaveCount(1);
  }
  const row = page.locator(".row[data-block]").first();
  await expect(row.locator("[data-provenance]")).toHaveCount(4); // characters, tokens, % of window, % of used
  for (const t of await page.getByTestId("top-row").all()) await expect(t.locator("[data-provenance]")).toHaveCount(2);
});
