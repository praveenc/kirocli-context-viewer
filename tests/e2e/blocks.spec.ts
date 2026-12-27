// The blocks table, and the always-on blocks of the startup view. Expected values come from the
// locked golden files.
import type { Page } from "@playwright/test";
import { test, expect } from "./harness.js";
import { golden } from "../helpers/golden.js";
import { fmtTokens } from "../../src/web/lib/format.js";

test.use({ viewport: { width: 1500, height: 1000 } });

const endBlocks = (f: string) => golden(f).checkpoints.find((c) => c.after === "end")!.blocks;
const ids = (page: Page) => page.getByTestId("table-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-block")!));
const count = (page: Page) => page.getByTestId("block-count");

/** Every row of the table: it is a virtual list, so scroll the page through it. */
async function allIds(page: Page): Promise<string[]> {
  const seen = new Set<string>();
  await page.getByTestId("blocks-table").evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 200));
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(30);
    for (const id of await ids(page)) seen.add(id);
    if (await page.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 1)) break;
    await page.evaluate(() => window.scrollBy(0, 500));
  }
  return [...seen];
}

test("AC-21 the table shows the 15 largest blocks, then all, largest first, and sorts by a column", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  const want = endBlocks("f02-tools").filter((b) => b.inWindow);
  await expect(count(page)).toContainText(`${want.length} of ${want.length}`);
  await expect(page.getByTestId("table-row")).toHaveCount(15);
  const size = new Map(want.map((b) => [b.id, b.tokens]));
  const top = await ids(page);
  expect(top.map((id) => size.get(id)!)).toEqual([...size.values()].sort((a, b) => b - a).slice(0, 15));
  await page.getByTestId("show-all").click();
  expect((await allIds(page)).sort()).toEqual(want.map((b) => b.id).sort());

  const head = page.getByTestId("blocks-table").locator("thead");
  await head.getByRole("button", { name: "Turn", exact: true }).click();
  await expect(head.locator("th").first()).toHaveAttribute("aria-sort", "ascending");
  await expect(page.getByTestId("table-row").first().locator("td").first()).toHaveText("start");
  await head.getByRole("button", { name: /^Turn/ }).click();
  await expect(head.locator("th").first()).toHaveAttribute("aria-sort", "descending");
});

test("AC-20 the filters by part and by turn show the right rows and leave the totals unchanged", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  const inWin = endBlocks("f02-tools").filter((b) => b.inWindow);
  const totals = () => page.getByTestId("figures").textContent();
  const before = await totals();
  await kcv.showAll(page);
  const results = inWin.filter((b) => b.type === "tool.result" || b.type === "tools.loaded_specs");
  const output = page.getByTestId("legend").locator('[data-part="Tool output"]');
  await output.click();
  const shown = await allIds(page);
  expect(shown.length).toBeGreaterThan(5);
  expect(shown.every((id) => results.some((b) => b.id === id))).toBe(true);
  expect(shown).toEqual(expect.arrayContaining(inWin.filter((b) => b.type === "tool.result").map((b) => b.id)));
  await expect(count(page)).toContainText(`${shown.length} of ${inWin.length}`);
  expect(await totals()).toBe(before);

  // The matrix filters by turn.
  await page.keyboard.press("Escape");
  await page.getByTestId("filter-chip").click();
  await page.getByRole("button", { name: "Turn × part" }).click();
  await page.getByTestId("matrix").locator('tr[data-turn="2"] th button').click();
  await page.keyboard.press("Escape");
  const turn2 = inWin.filter((b) => b.turnIndex === 2 && b.group !== "always-on").map((b) => b.id);
  expect(turn2.length).toBeGreaterThan(0);
  expect((await allIds(page)).sort()).toEqual(turn2.sort());
  expect(await totals()).toBe(before);
  // The chip clears the filter.
  await page.getByTestId("filter-chip").click();
  await expect(count(page)).toContainText(`${inWin.length} of ${inWin.length}`);
});

test("AC-20 ui the table groups by turn and by part, and a click opens the block", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await kcv.showAll(page);
  const by = page.getByRole("group", { name: "Group the blocks by" });
  await by.getByRole("button", { name: "Part" }).click();
  await expect(page.getByTestId("table-group").first()).toContainText(/System prompt|Tool schemas|Steering/);
  await by.getByRole("button", { name: "Turn" }).click();
  await expect(page.getByTestId("table-group").first()).toContainText("Startup");
  await by.getByRole("button", { name: "None" }).click();
  const id = (await ids(page))[3]!;
  await page.locator(`[data-testid="table-row"][data-block="${id}"]`).click();
  await expect(page).toHaveURL(`${kcv.url}#/s/${kcv.id("f02-tools")}/b/${encodeURIComponent(id)}`);
  await expect(page.locator(`[data-testid="table-row"][data-block="${id}"]`)).toHaveClass("on");
});

test("AC-20 evicted blocks are not in the table and look different in the turn that made them", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f04-compaction"));
  const all = endBlocks("f04-compaction");
  const live = all.filter((b) => b.inWindow).map((b) => b.id);
  const gone = all.filter((b) => !b.inWindow).map((b) => b.id);
  expect(gone.length).toBeGreaterThan(0);
  await kcv.showAll(page);
  expect((await allIds(page)).sort()).toEqual(live.sort());
  const seen: string[] = [];
  for (const row of await page.getByTestId("turn-row").all()) await row.getByRole("button").first().click();
  for (const it of await page.getByTestId("request-item").all()) {
    const id = (await it.getAttribute("data-block"))!;
    const tagged = (await it.locator(".tag").count()) > 0;
    expect(tagged, id).toBe(gone.includes(id));
    if (tagged) seen.push(id);
  }
  expect(seen.sort()).toEqual(gone.sort());
});

test("AC-27 the startup view lists every always-on block of the golden session with the right sizes", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f01-single-turn"));
  const want = endBlocks("f01-single-turn").filter((b) => b.group === "always-on" && b.inWindow).sort((a, b) => b.tokens - a.tokens);
  expect(want.length).toBeGreaterThan(5);
  await page.goto(`${kcv.url}#/s/${kcv.id("f01-single-turn")}/r/0`);
  const rows = page.getByTestId("inspector").getByTestId("block-row");
  await expect(rows).toHaveCount(want.length);
  for (const b of want) {
    const size = rows.and(page.locator(`[data-block="${b.id}"]`)).locator(".tok");
    await expect(size).toHaveText(`${b.provenance.tokens === "estimated" ? "~" : ""}${fmtTokens(b.tokens)}`);
    await expect(size).toHaveAttribute("data-provenance", b.provenance.tokens);
  }
});

for (const [w, h] of [[390, 700], [1280, 720], [1500, 1000]] as const)
  test(`AC-20 ui the last block row can be scrolled into view at ${w} x ${h} (#81)`, async ({ page, kcv }) => {
    await page.setViewportSize({ width: w, height: h });
    await kcv.open(page, kcv.id("f02-tools"));
    await kcv.showAll(page);
    await page.mouse.move(w / 2, h / 2);
    // The mouse wheel, as a user does. A script could also scroll an overflow: hidden box.
    for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 400);
    await page.waitForTimeout(200);
    const hit = await page.getByTestId("table-row").last().evaluate((row) => {
      const b = row.getBoundingClientRect();
      const e = document.elementFromPoint(b.left + 20, b.top + b.height / 2);
      return { inWindow: b.bottom <= innerHeight + 0.5 && b.top >= 0, reachable: !!e && row.contains(e) };
    });
    expect(hit).toEqual({ inWindow: true, reachable: true });
  });
