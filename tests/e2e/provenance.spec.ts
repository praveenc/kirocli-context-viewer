import { test, expect } from "./harness.js";

// Every number has a provenance (NFR-R1): a lighter style for estimates, one legend per view, and the
// word itself on hover and for screen readers (D-110). The headline percentage is kiro-cli's figure
// (reported, D-01) when known, and the viewer's estimate otherwise.

test("AC-07 ui the headline percentage is reported when kiro-cli wrote it and estimated after a compaction", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f04-compaction"));
  await kcv.details(page, "blocks");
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
  await kcv.details(page, "blocks");
  await expect(page.getByTestId("usage-prov").locator("[data-provenance]")).toHaveAttribute("data-provenance", "estimated");
  await expect(page.getByTestId("window-bar")).toHaveAttribute("aria-label", /estimated/);
  // The placeholder 20 keeps it estimated.
  await w.next();
  await w.next();
  await page.waitForTimeout(500);
  await expect(page.getByTestId("usage-pct")).not.toHaveText("20.00%");
  await expect(page.getByTestId("usage-prov").locator("[data-provenance]")).toHaveAttribute("data-provenance", "estimated");
});

test("AC-07 ui every number in the list, legend, blocks table, credits and turns has a provenance", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  const list = await page.getByTestId("consumer").locator(".consumer-tokens").all();
  expect(list.length).toBeGreaterThan(5);
  for (const r of list) await expect(r.locator("[data-provenance]")).toHaveCount(1);
  await kcv.details(page, "blocks");
  for (const it of await page.locator(".legend-item").all()) await expect(it.locator("[data-provenance]")).toHaveCount(1);
  await expect(page.locator(".row[data-block]").first().locator("[data-provenance]")).toHaveCount(4); // characters, tokens, % of window, % of used
  await kcv.details(page, "turns");
  for (const c of await page.getByTestId("credits").locator(".kv .v").all()) {
    const unknown = (await c.innerText()).includes("unknown");
    await expect(c.locator("[data-provenance]")).toHaveCount(unknown ? 0 : 1);
  }
  for (const r of await page.getByTestId("turn-row").all()) {
    for (const col of ["requests", "context", "approval"]) await expect(r.locator(`[data-col="${col}"] [data-provenance]`)).toHaveCount(1);
    const credit = r.locator('[data-col="credits"]');
    await expect(credit.locator("[data-provenance]")).toHaveCount((await credit.innerText()).includes("unknown") ? 0 : 1);
  }
});

test("AC-07 ui an estimate is lighter than an exact number, one legend says so, and no cell has a badge", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await expect(page.getByTestId("provenance-legend")).toHaveCount(1);
  await kcv.details(page, "startup");
  const color = (p: string) => page.getByTestId("startup-table").locator(`.num-${p} .num-value`).first().evaluate((e) => getComputedStyle(e).color);
  expect(await color("estimated")).not.toBe(await color("reported"));
  // The word is there for screen readers and on hover, and takes no room.
  const words = await page.getByTestId("startup-table").locator(".prov").evaluateAll((els) => els.map((e) => [e.textContent, e.getAttribute("title") !== null, e.getBoundingClientRect().width]));
  expect(words.length).toBeGreaterThan(10);
  for (const [text, title, width] of words) {
    expect(text).toMatch(/^(reported|derived|estimated)$/);
    expect(title).toBe(true);
    expect(width).toBe(0);
  }
  await kcv.details(page, "about");
  for (const p of ["reported", "derived", "estimated"]) await expect(page.locator(`.about .num-${p}`).first()).toBeVisible();
});
