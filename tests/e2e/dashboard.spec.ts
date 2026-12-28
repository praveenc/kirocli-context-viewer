// The dashboard on the sample session: the figures, the findings, the chart, the turns, the breakdown
// and the inspector behind each of them.
import type { Page } from "@playwright/test";
import { test as base, expect, type Kcv } from "./harness.js";
import { SAMPLE_ID, SAMPLE_SECRET, writeSampleSessions } from "../helpers/sample-session.js";

const test = base.extend<{ sample: Kcv }>({
  sample: async ({ kcv }, use) => {
    writeSampleSessions(kcv.home);
    await use(kcv);
  },
});
test.use({ viewport: { width: 1440, height: 1000 } });

const inspector = (page: Page) => page.getByTestId("inspector");
const title = (page: Page) => page.getByTestId("insp-title");
/** The open inspector covers the right side of the page, so click a figure near its left edge. */
const figure = (page: Page, id: string) => page.getByTestId(`figure-${id}`).click({ position: { x: 20, y: 20 } });
const turn = (page: Page, n: number) => page.locator(`[data-testid="turn-row"][data-turn="${n}"]`);

test("AC-21 ui the five figures say what stands out, and each leads to what it counts", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  await expect(page.getByTestId("figures").getByRole("button")).toHaveCount(5);
  await expect(page.getByTestId("figure-used")).toHaveText(/^Context used\d\d\.\d%[\d.]+k of 200k · ~\d+ turns left$/);
  await expect(page.getByTestId("figure-jump")).toContainText("turn 8 · execute_bash npm te");
  await expect(page.getByTestId("figure-unused")).toContainText("% of used");
  await expect(page.getByTestId("figure-failed")).toHaveText(/^Failed or denied43 failed 1 denied · [\d.]+k? tokens$/);

  await figure(page, "jump");
  await expect(title(page)).toContainText("npm test -- --verbose");
  await expect(page.getByTestId("why-big")).toContainText("no line range, maximum or filter");
  await figure(page, "failed");
  await expect(page.getByTestId("bad-call")).toHaveCount(4);
  await expect(page.getByTestId("bad-call").first()).toContainText("MCP tool not loaded first");
  await figure(page, "unused");
  await expect(page.getByTestId("unused-group").first()).toContainText("never used of");
  // The open inspector covers the figure of the credits.
  await page.keyboard.press("Escape");
  await figure(page, "credits");
  await expect(page.getByTestId("credit-row")).toHaveCount(9);
  await figure(page, "used");
  await expect(inspector(page)).toHaveAttribute("data-open", "false");
});

test("AC-21 ui What to fix names the findings, and a chip opens the block with its fix", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  const card = page.getByTestId("findings");
  const cards = page.getByTestId("finding");
  await expect(cards).toHaveCount(0);
  await expect(card.locator("summary")).toContainText(/\d findings/);
  await sample.expand(page, "findings");
  await expect(cards.first()).toBeVisible(); // the cards render after the toggle event, and the next line does not wait
  const rank = await cards.locator(".sev").allTextContents();
  expect(rank.length).toBeGreaterThan(2);
  const order = ["high", "medium", "low"];
  expect(rank).toEqual([...rank].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
  await expect(cards.first()).toContainText("Fix");
  await cards.first().locator("button[data-block]").first().click();
  await expect(page.getByTestId("fix")).not.toBeEmpty();
});

test("AC-12 ui a replay moves the whole page request by request, pauses, and ends at the latest request", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  const play = page.getByTestId("replay");
  const asOf = page.getByTestId("as-of");
  const scrub = page.getByTestId("scrub");
  const used = page.getByTestId("figure-used");
  const end = await used.textContent();
  const turns = await page.getByTestId("turn-row").count();
  await expect(page.getByTestId("chart-later")).toHaveCount(0);

  await play.click();
  await expect(play).toContainText("Pause");
  await expect(asOf).toContainText("startup");
  await expect(page.getByTestId("turn-row")).toHaveCount(1);
  await expect(used).not.toHaveText(end!);
  await expect(page.getByTestId("chart-later")).toHaveCount(1);
  await expect.poll(() => scrub.inputValue().then(Number)).toBeGreaterThan(1);
  await play.click();
  await expect(play).toContainText("Replay");
  const paused = await scrub.inputValue();
  await page.waitForTimeout(1000);
  expect(await scrub.inputValue()).toBe(paused);
  await expect(page.getByTestId("reset")).toContainText("1");
  // Play goes on from there to the end, and the whole page is back.
  await play.click();
  await expect(page.getByTestId("chart-later")).toHaveCount(0, { timeout: 20_000 });
  await expect(play).toContainText("Replay");
  await expect(used).toHaveText(end!);
  await expect(page.getByTestId("turn-row")).toHaveCount(turns);

  // The scrubber works from the keyboard, and Reset filters ends the replay.
  await scrub.focus();
  await page.keyboard.press("Home");
  await expect(asOf).toContainText("startup");
  await page.getByTestId("reset").click();
  await expect(used).toHaveText(end!);
  await expect(page.getByTestId("reset")).toBeDisabled();
});

test("AC-20 ui a legend part, a turn and a cell filter the table, and Reset filters clears them", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  const count = page.getByTestId("block-count");
  const chip = page.getByTestId("filter-chip");
  const all = await count.textContent();
  const total = await page.getByTestId("figure-used").textContent();
  const steering = page.getByTestId("legend").locator('[data-part="Steering"]');
  await steering.click();
  await expect(steering).toHaveAttribute("aria-pressed", "true");
  await expect(chip).toContainText("Steering");
  await expect(title(page)).toHaveText("Steering");
  await expect(page.getByTestId("figure-used")).toHaveText(total!);
  await steering.click();
  await expect(count).toHaveText(all!);
  await expect(inspector(page)).toHaveAttribute("data-open", "false");

  await page.getByRole("button", { name: "Turn × part" }).click();
  const matrix = page.getByTestId("matrix");
  await matrix.locator('tr[data-turn="2"] button[data-part="Tool calls"]').click();
  await expect(chip).toContainText("Turn 2, Tool calls");
  await expect(page.getByTestId("inspector").getByTestId("block-row")).toHaveCount(3);
  await expect(page.getByTestId("table-row")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(chip).toContainText("Turn 2");
  await page.getByTestId("reset").click();
  await expect(chip).toHaveCount(0);
  await expect(count).toHaveText(all!);
  // The totals of the matrix are the window.
  await expect(matrix.locator("tfoot .t")).toHaveText((/([\d.]+k) of/.exec(total!))![1]!);
});

test("AC-12 ui the chart names each turn with its prompt, and the replay controls are under the legend (#124)", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  const turns = page.getByTestId("plot").locator("text.turn");
  await expect(turns).toHaveCount(10);
  await expect(turns.nth(1)).toHaveText(/^T1 Add a dark/);
  await expect(page.getByTestId("jump-label").filter({ hasText: "execute_bash npm" })).toBeVisible();
  const legend = (await page.getByTestId("legend").boundingBox())!;
  expect((await page.getByTestId("replay").boundingBox())!.y).toBeGreaterThan(legend.y + legend.height);
  await turns.nth(1).click();
  await expect(turns.nth(1)).toHaveClass(/cur/);
});

test("AC-26 ui the chart works from the keyboard and the pointer", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  const plot = page.getByTestId("plot");
  await plot.focus();
  await page.keyboard.press("Home");
  await expect(title(page)).toHaveText("Startup, before the first prompt");
  await expect(plot).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("stepper")).toContainText("Request 1");
  await expect(page.getByTestId("chart-tip")).toContainText("Request 1, turn 1");
  await expect(plot).toHaveAttribute("aria-valuetext", /^Request 1, turn 1: [\d.]+% of the window used/);
  await page.keyboard.press("End");
  await expect(plot).toHaveAttribute("aria-valuetext", /turn 9/);
  await page.keyboard.press("Escape");
  await expect(inspector(page)).toHaveAttribute("data-open", "false");
  await expect(plot).toBeFocused();
  // The pointer shows the same details, and a click opens the request.
  await plot.hover({ position: { x: 200, y: 100 } });
  await expect(page.getByTestId("chart-tip")).toContainText("used");
  await plot.click({ position: { x: 200, y: 100 } });
  await expect(page.getByTestId("stepper")).toContainText("Request");
  // A mark opens its block.
  await page.locator('[data-testid="chart-event"][data-kind="denied"]').click();
  await expect(page.getByTestId("reason")).toHaveText("Denied permission rule");
});

test("AC-26 ui a row opens in place, and only Inspect or an item opens the inspector", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  await turn(page, 2).getByRole("button").first().press("Enter");
  await expect(turn(page, 2).getByRole("button").first()).toHaveAttribute("aria-expanded", "true");
  await expect(inspector(page)).toHaveAttribute("data-open", "false");
  const items = page.locator('[data-testid="requests"][data-turn="2"]').getByTestId("request-item");
  // Each failed search and its result under it.
  await expect(items.filter({ has: page.locator('[data-kind="failed"]') })).toHaveCount(6);
  await turn(page, 2).getByRole("button", { name: "Inspect turn 2" }).click();
  await expect(title(page)).toHaveText("Check how other apps do it.");
  await expect(page.getByTestId("insp-close")).toBeFocused();
  await page.getByTestId("stepper").getByRole("button", { name: "Next" }).click();
  await expect(title(page)).toHaveText("Try the docs server.");
  await page.keyboard.press("Escape");
  await expect(turn(page, 2).getByRole("button", { name: "Inspect turn 2" })).toBeFocused();
});

test("AC-22 ui the breakdown goes from a part to a block to what is inside it", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  await sample.expand(page, "breakdown");
  const ice = page.getByTestId("icicle");
  await ice.getByRole("button", { name: /npm test/ }).click();
  await expect(title(page)).toContainText("npm test");
  await page.keyboard.press("Escape");
  await ice.getByRole("button", { name: /^Skills/ }).click();
  await inspector(page).getByTestId("block-row").filter({ hasText: "index" }).click();
  await expect(page.getByTestId("inside-part").first()).toBeVisible();
  await expect(inspector(page)).toContainText("never used");
});

test("AC-22 ui a long output shows its start, its heaviest part and its end, then all lines", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  const sizes: number[] = [];
  page.on("response", async (r) => {
    if (r.url().includes("lines=start")) sizes.push((await r.body()).length);
  });
  await figure(page, "jump");
  const text = page.getByTestId("insp-content").getByTestId("long-text");
  await expect(text.getByTestId("heavy-label")).toHaveText("Heaviest part: console.log output, 1,800 of 1,847 lines (97%).");
  await expect(text.locator("pre")).toContainText("> app@0.4.0 test");
  await expect(text.locator("pre")).toContainText("Tests  1 failed | 63 passed (64)");
  await expect(text.getByTestId("heavy-lines").first()).toContainText("stdout | src/ThemeToggle.test.tsx");
  expect(Math.max(...sizes)).toBeLessThan(5000);
  expect((await text.locator("pre").textContent())!.split("\n").length).toBeLessThan(40);
  await text.getByTestId("show-all-lines").click();
  await expect(text.locator(".gap")).toHaveCount(0);
  await expect(text.locator("pre")).toContainText("render: 450 }");
  await expect(inspector(page)).not.toContainText(SAMPLE_SECRET);
});

test("AC-22 ui a call and its result point at each other, with the reason, the hook and earlier copies", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  await turn(page, 5).getByRole("button").first().click();
  const item = (name: string) => page.locator('[data-testid="requests"][data-turn="5"]').getByTestId("request-item").filter({ hasText: name });
  await item("fs_write").first().click();
  await expect(page.getByTestId("call-hooks")).toContainText("eslint-PostToolUse");
  await expect(inspector(page)).toContainText("What this call put in the window");
  await expect(page.getByTestId("insp-content")).toContainText("src/App.tsx");
  await inspector(page).getByTestId("block-row").first().click();
  await expect(inspector(page)).toContainText("The call that produced it");
  // Back goes one view back, and so does the browser.
  await page.getByTestId("insp-back").click();
  await expect(page.getByTestId("call-hooks")).toBeVisible();
  await expect(page.getByTestId("insp-back")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await item("fs_read").nth(1).click();
  await expect(page.getByTestId("same-content")).toContainText("already in the window from turn 1");
  await page.getByTestId("breadcrumb").getByRole("button", { name: "Turn 5" }).click();
  await expect(title(page)).toHaveText("Wire it up.");
  await page.goBack();
  await expect(page.getByTestId("same-content")).toBeVisible();
});

test("AC-10 ui a compaction is a mark on the chart, and an evicted block still opens and says so", async ({ page, sample }) => {
  await sample.open(page, sample.id("f04-compaction"));
  await expect(page.locator('[data-testid="chart-event"][data-kind="compact"]')).toHaveCount(1);
  await expect(page.getByTestId("session-meta")).toContainText("1 compaction");
  await turn(page, 2).getByRole("button").first().click();
  const gone = page.getByTestId("request-item").filter({ hasText: "evicted" }).filter({ hasText: "b.log" }).last();
  await gone.click();
  await expect(inspector(page)).toContainText("Evicted");
  await expect(page.getByTestId("insp-content")).not.toBeEmpty();
});

test("AC-19 ui a live session updates the page, and the open item stays open", async ({ page, sample }) => {
  const w = sample.writer("f02-tools");
  for (let i = 0; i < 8; i++) await w.next();
  await sample.open(page, w.sessionId);
  await page.getByTestId("table-row").filter({ hasText: "ls -la" }).filter({ hasText: "Tool result" }).first().click();
  await expect(page.getByTestId("insp-content")).toContainText("README.md");
  const requests = async () => Number(await page.getByTestId("plot").getAttribute("aria-valuemax"));
  const before = await requests();
  const total = await page.getByTestId("figure-used").textContent();
  // Watch the open item: its content must never leave the page while the session grows.
  await page.evaluate(() => {
    const s = window as unknown as { __gone: boolean };
    s.__gone = false;
    new MutationObserver(() => {
      if (!document.querySelector("[data-testid=insp-content]")) s.__gone = true;
    }).observe(document.body, { subtree: true, childList: true });
  });
  while (w.remaining > 0) await w.next();
  await expect.poll(requests, { timeout: 5000 }).toBeGreaterThan(before);
  await expect(page.getByTestId("figure-used")).not.toHaveText(total!);
  await expect(page.locator('[data-testid="chart-event"][data-kind="failed"]').first()).toBeVisible();
  await expect(page.getByTestId("insp-content")).toContainText("README.md");
  expect(await page.evaluate(() => (window as unknown as { __gone: boolean }).__gone)).toBe(false);
});

test("AC-26 ui on a phone the inspector takes the screen below the header, and the matrix scrolls in its box", async ({ page, sample }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await sample.open(page, SAMPLE_ID);
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await page.getByRole("button", { name: "Turn × part" }).click();
  const region = page.getByRole("region", { name: "Turns by harness part" });
  expect(await region.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  const name = region.locator('tr[data-turn="8"] th');
  const at = (await name.boundingBox())!.x;
  await region.evaluate((e) => (e.scrollLeft = 200));
  expect(Math.abs((await name.boundingBox())!.x - at), "the first column stays").toBeLessThan(5);
  expect(await sideways()).toBe(0);
  await figure(page, "jump");
  await expect.poll(async () => (await inspector(page).boundingBox())!.x).toBe(0);
  const box = (await inspector(page).boundingBox())!;
  expect(box.width).toBe(390);
  expect(Math.round(box.y + box.height)).toBe(844);
  expect(await sideways()).toBe(0);
  await inspector(page).getByRole("button", { name: "Close", exact: true }).click();
  await expect(inspector(page)).toHaveAttribute("data-open", "false");
});
