import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { test, expect } from "./harness.js";
import { REPO } from "../helpers/live-writer.js";

test.use({ viewport: { width: 1500, height: 1000 } });

interface GoldBlock {
  id: string;
  type: string;
  status?: string;
  turnIndex?: number;
  inWindow: boolean;
  tokens: number;
}
interface Gold {
  checkpoints: { blocks: GoldBlock[] }[];
  subLedgers: Record<string, { blocks: GoldBlock[] }>;
}

function golden(fixture: string): Gold {
  return JSON.parse(readFileSync(join(REPO, "fixtures", "golden", `${fixture}.json`), "utf8")) as Gold;
}
function endBlocks(fixture: string): GoldBlock[] {
  const g = golden(fixture);
  return g.checkpoints[g.checkpoints.length - 1]!.blocks;
}

/** Ids of the rows in the list, in window order. The list is virtualized, so scroll through it. */
async function rowIds(page: Page): Promise<string[]> {
  return page.getByTestId("block-rows").evaluate(async (el) => {
    const seen: string[] = [];
    el.scrollTop = 0;
    for (;;) {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      for (const r of el.querySelectorAll<HTMLElement>("[data-block]")) {
        const id = r.dataset.block!;
        if (!seen.includes(id)) seen.push(id);
      }
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) break;
      el.scrollTop += el.clientHeight - 64;
    }
    el.scrollTop = 0;
    return seen;
  });
}

/** Same ids, order aside: the golden files do not fix the order of always-on blocks. */
const sorted = (ids: string[]): string[] => [...ids].sort();

async function totals(page: Page): Promise<{ pct: string | null; bar: string | null }> {
  return { pct: await page.getByTestId("usage-pct").textContent(), bar: await page.getByTestId("window-bar").getAttribute("aria-label") };
}

async function pickCheck(page: Page, name: string, value: string): Promise<void> {
  const d = page.getByTestId(`filter-${name}`);
  if (!(await d.evaluate((e) => (e as HTMLDetailsElement).open))) await d.locator("summary").click();
  await d.locator(`input[data-value="${value}"]`).check();
  await d.locator("summary").click();
}

test("AC-20 filters by type, status, turn and scope show the right rows and leave the totals unchanged", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await kcv.details(page, "blocks");
  const before = await totals(page);
  const all = endBlocks("f02-tools");
  const inWin = all.filter((b) => b.inWindow);
  const summary = page.getByTestId("filter-summary");
  await expect(summary).toHaveText(`${inWin.length} of ${all.length} blocks`);
  expect(await rowIds(page)).toEqual(inWin.map((b) => b.id));

  // status
  await pickCheck(page, "status", "denied");
  const denied = inWin.filter((b) => b.status === "denied");
  expect(denied.length).toBeGreaterThan(0);
  await expect(summary).toHaveText(`${denied.length} of ${all.length} blocks`);
  expect(await rowIds(page)).toEqual(denied.map((b) => b.id));
  await expect(page.locator(".row[data-block]").first()).toHaveAttribute("data-status", "denied");
  expect(await totals(page)).toEqual(before);
  await page.getByRole("button", { name: "Clear filters" }).click();

  // type
  await pickCheck(page, "type", "tool.result");
  const results = inWin.filter((b) => b.type === "tool.result");
  await expect(summary).toHaveText(`${results.length} of ${all.length} blocks`);
  expect(await rowIds(page)).toEqual(results.map((b) => b.id));
  expect(await totals(page)).toEqual(before);
  await page.getByRole("button", { name: "Clear filters" }).click();

  // turn
  await pickCheck(page, "turn", "2");
  const turn2 = inWin.filter((b) => b.turnIndex === 2);
  expect(turn2.length).toBeGreaterThan(0);
  await expect(summary).toHaveText(`${turn2.length} of ${all.length} blocks`);
  expect(await rowIds(page)).toEqual(turn2.map((b) => b.id));
  expect(await totals(page)).toEqual(before);

  // two filters together, then the title text
  await pickCheck(page, "status", "failed");
  const both = turn2.filter((b) => b.status === "failed");
  expect(await rowIds(page)).toEqual(both.map((b) => b.id));
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByTestId("filter-text").fill("zzz-no-such-title");
  await expect(summary).toHaveText(`0 of ${all.length} blocks`);
  expect(await totals(page)).toEqual(before);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(summary).toHaveText(`${inWin.length} of ${all.length} blocks`);

  // a click opens the block in the inspector by hash route, closes the drawer and marks the row
  const target = inWin.find((b) => b.type === "tool.result")!;
  await page.locator(`.row[data-block="${target.id}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/b/${encodeURIComponent(target.id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
  await expect(page.getByTestId("details")).toHaveCount(0);
  await expect(page.getByTestId("inspector")).toBeVisible();
  await kcv.details(page, "blocks");
  await expect(page.locator(`.row[data-block="${target.id}"]`)).toHaveAttribute("aria-selected", "true");
});

test("AC-20 the scope filter lists one sub-agent run and leaves the totals unchanged", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f03-subagent"));
  await kcv.details(page, "blocks");
  const before = await totals(page);
  const g = golden("f03-subagent");
  const runs = Object.entries(g.subLedgers);
  expect(runs.length).toBeGreaterThan(1);
  const main = endBlocks("f03-subagent").filter((b) => b.inWindow);
  const summary = page.getByTestId("filter-summary");
  // The exchange rows offer an "Open run" button.
  await expect(page.getByRole("button", { name: "Open run" }).first()).toBeVisible();

  // The main session, then one option for each run (#93).
  await expect(page.getByTestId("filter-scope").locator("option")).toHaveCount(1 + runs.length);
  await expect(page.getByTestId("filter-scope").locator("option:checked")).toHaveText("Main session");
  expect(sorted(await rowIds(page))).toEqual(sorted(main.map((b) => b.id)));

  for (const [id, run] of runs) {
    await page.getByTestId("filter-scope").selectOption(id);
    const expected = run.blocks.filter((b) => b.inWindow).map((b) => b.id);
    await expect(summary).toHaveText(`${expected.length} of ${run.blocks.length} blocks`);
    expect(sorted(await rowIds(page))).toEqual(sorted(expected));
    await expect(page.locator(".row[data-block]").first().locator(".scope")).not.toHaveText("main");
    expect(await totals(page)).toEqual(before);
  }
  // The filter does not open the view of the run. Opening and closing that view must not empty the list.
  await expect(page.getByTestId("subagent-view")).toHaveCount(0);
  const last = runs[runs.length - 1]![1];
  expect(sorted(await rowIds(page))).toEqual(sorted(last.blocks.filter((b) => b.inWindow).map((b) => b.id)));
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(summary).toHaveText(`${main.length} of ${endBlocks("f03-subagent").length} blocks`);
  expect(sorted(await rowIds(page))).toEqual(sorted(main.map((b) => b.id)));
});

test("AC-20 evicted blocks show only with Show evicted and look different", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f04-compaction"));
  await kcv.details(page, "blocks");
  const before = await totals(page);
  const all = endBlocks("f04-compaction");
  const live = all.filter((b) => b.inWindow);
  const evicted = all.filter((b) => !b.inWindow);
  expect(evicted.length).toBeGreaterThan(0);
  const summary = page.getByTestId("filter-summary");

  await expect(summary).toHaveText(`${live.length} of ${all.length} blocks`);
  expect(sorted(await rowIds(page))).toEqual(sorted(live.map((b) => b.id)));
  await expect(page.locator(".row.evicted")).toHaveCount(0);

  await page.getByTestId("filter-evicted").check();
  await expect(summary).toHaveText(`${all.length} of ${all.length} blocks`);
  expect(sorted(await rowIds(page))).toEqual(sorted(all.map((b) => b.id)));
  const evictedIds = await page.locator(".row.evicted[data-block]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.block));
  for (const b of evicted) {
    const row = page.locator(`.row[data-block="${b.id}"]`);
    await row.scrollIntoViewIfNeeded();
    await expect(row).toHaveClass(/evicted/);
    await expect(row.locator(".badge.evicted")).toHaveText(/evicted/);
  }
  expect(evictedIds.length).toBeGreaterThan(0);
  const liveRow = page.locator(`.row[data-block="${live[0]!.id}"]`);
  await expect(liveRow).not.toHaveClass(/evicted/);
  expect(await totals(page)).toEqual(before);

  await page.getByTestId("filter-evicted").uncheck();
  expect(sorted(await rowIds(page))).toEqual(sorted(live.map((b) => b.id)));
});

test("AC-20 ui only one filter picker is open at a time, and a click outside or Escape closes it", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await kcv.details(page, "blocks");
  const isOpen = (n: string) => page.getByTestId(`filter-${n}`).evaluate((e) => (e as HTMLDetailsElement).open);
  await page.getByTestId("filter-type").locator("summary").click();
  expect(await isOpen("type")).toBe(true);
  await page.getByTestId("filter-group").locator("summary").click();
  expect(await isOpen("group")).toBe(true);
  expect(await isOpen("type")).toBe(false);
  await page.getByTestId("filter-status").locator("summary").click();
  expect(await isOpen("status")).toBe(true);
  expect(await isOpen("group")).toBe(false);
  await expect(page.locator("details.pick[open]")).toHaveCount(1);
  // a checkbox click keeps the picker open
  await page.getByTestId("filter-status").locator('input[data-value="denied"]').check();
  expect(await isOpen("status")).toBe(true);
  // outside click
  await page.getByTestId("filter-summary").click();
  await expect(page.locator("details.pick[open]")).toHaveCount(0);
  // Escape closes and returns focus to the summary
  await page.getByTestId("filter-turn").locator("summary").click();
  expect(await isOpen("turn")).toBe(true);
  await page.keyboard.press("Escape");
  expect(await isOpen("turn")).toBe(false);
  await expect(page.getByTestId("filter-turn").locator("summary")).toBeFocused();
});
