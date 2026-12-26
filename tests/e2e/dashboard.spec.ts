// The dashboard on the sample session: the finding, the four figures, the chart, the ranked list
// and the inspector behind each of them.
import type { Page } from "@playwright/test";
import { test as base, expect, type Kcv } from "./harness.js";
import { FIRST_TURN_ID, SAMPLE_ID, SAMPLE_SECRET, writeSampleSessions } from "../helpers/sample-session.js";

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
const chip = (page: Page) => page.getByTestId("clear-selection");

test("AC-21 ui one sentence names the biggest cost and the figures show the rest", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  await expect(page.getByTestId("finding")).toHaveText(/^Turn 8’s command output is the biggest single cost: [\d.]+k tokens, 1\d% of the window\.$/);
  await expect(page.getByTestId("finding-detail")).toContainText("fs_read src/App.tsx ran 3 times");
  await expect(page.getByTestId("figure-window")).toContainText("of 200k tokens");
  await expect(page.getByTestId("figure-jump")).toHaveText(/^Biggest jump\+[\d.]+k tokensIn one request, turn 8: execute_bash npm test -- --verbose$/);
  await expect(page.getByTestId("figure-failures")).toContainText("5");
  await expect(page.getByTestId("figure-startup")).toContainText(/^Startup size[\d.]+k tokens/);

  await page.goto("about:blank");
  await sample.open(page, FIRST_TURN_ID);
  await expect(page.getByTestId("finding")).toHaveText(/^Startup is the biggest cost: \d+% of the context used so far/);
  await expect(page.getByTestId("figure-jump")).toContainText("load_resource");
});

test("AC-21 ui each figure leads to what it counts", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  await page.getByTestId("figure-jump").click();
  await expect(inspector(page)).toContainText("npm test -- --verbose");
  await expect(chip(page)).toContainText("Turn 8");
  await page.getByTestId("figure-failures").click();
  await expect(chip(page)).toContainText("All failed or blocked calls");
  expect(await page.getByTestId("consumer").evaluateAll((els) => els.map((e) => e.getAttribute("data-key")).sort())).toEqual(["cancelled:docs-server::open_page", "denied:execute_bash", "failed:remote_web_search"]);
  await page.getByTestId("figure-window").click();
  await expect(chip(page)).toHaveCount(0);
  await page.getByTestId("figure-startup").click();
  await expect(page.locator("#tab-startup")).toHaveAttribute("aria-selected", "true");
});

test("AC-21 ui the list opens by block type, and shows 8 rows, then all, in four groupings", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  const rows = page.getByTestId("consumer");
  await expect(page.getByRole("group", { name: "Group by" }).getByRole("button")).toHaveText(["Block type", "Item", "Tool", "MCP server"]);
  await expect(page.getByRole("button", { name: "Block type", exact: true })).toHaveAttribute("aria-pressed", "true");
  // A block type opens the list of its blocks, and each of them opens.
  await row(page, "tool.result").getByRole("button").click();
  await page.getByTestId("list-row").first().getByRole("button").click();
  await expect(page.getByTestId("insp-content")).toBeVisible();
  await page.keyboard.press("Escape");

  await byItem(page);
  await expect(rows).toHaveCount(8);
  await expect(rows.first()).toHaveAttribute("data-key", "call:execute_bash npm test -- --verbose");
  await expect(rows.first()).toContainText("Pipe it through tail or a filter.");
  await page.getByRole("button", { name: /^Show all \d+$/ }).click();
  expect(await rows.count()).toBeGreaterThan(15);
  await expect(row(page, "failed:remote_web_search")).toContainText("×3");
  await expect(row(page, "failed:remote_web_search")).toContainText("3 calls failed");
  await page.getByRole("button", { name: "Show top 8" }).click();
  await expect(rows).toHaveCount(8);
  for (const [name, key] of [["Tool", "execute_bash"], ["MCP server", "server:docs-server"]] as const) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(row(page, key)).toBeVisible();
  }
});

test("AC-12 ui a replay draws the chart request by request, pauses, stops and changes only the chart", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  const bars = page.getByTestId("bar");
  const play = page.getByTestId("replay");
  const tip = page.getByTestId("context-chart").getByRole("status");
  const all = await bars.count();
  const figure = await page.getByTestId("figure-window").textContent();
  await play.click();
  await expect(play).toHaveText("Pause");
  await expect(tip).toContainText("Startup");
  expect(await bars.count()).toBeLessThan(3);
  await expect.poll(() => bars.count()).toBeGreaterThan(2);
  await play.click();
  await expect(play).toHaveText("Resume");
  const paused = await bars.count();
  expect(paused).toBeLessThan(all);
  await page.waitForTimeout(1500);
  expect(await bars.count()).toBe(paused);
  await expect(page.getByTestId("figure-window")).toHaveText(figure!);
  // Resume plays to the end, and the whole chart is back.
  await play.click();
  await expect(play).toHaveText("Replay", { timeout: 20_000 });
  await expect(bars).toHaveCount(all);
  // Stop shows the whole chart at once and keeps the focus.
  await play.click();
  await page.getByTestId("replay-stop").click();
  await expect(bars).toHaveCount(all);
  await expect(play).toHaveText("Replay");
  await expect(play).toBeFocused();
  await expect(page.getByTestId("replay-stop")).toHaveCount(0);
});

test("AC-20 ui a band, a bar and a mark filter the list, and a bar and a mark open the item", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  await byItem(page);
  await page.locator('[data-testid="band"][data-group="always-on"]').click({ position: { x: 300, y: 40 } });
  await expect(chip(page)).toContainText("Always-on");
  await expect(page.locator('[data-testid="group-chip"][data-group="always-on"]')).toHaveAttribute("aria-pressed", "true");
  await expect(row(page, "system")).toBeVisible();
  await expect(row(page, "call:execute_bash npm test -- --verbose")).toHaveCount(0);
  await page.getByTestId("clear-selection").click();

  await page.locator('[data-testid="bar"][data-big]').click();
  await expect(chip(page)).toContainText("Turn 8");
  await expect(inspector(page)).toContainText("npm test -- --verbose");
  // The open item keeps its place: a dot on the chart and its row in the list.
  await expect(page.getByTestId("open-item")).toHaveCount(1);
  await expect(row(page, "call:execute_bash npm test -- --verbose")).toHaveClass(/current/);

  await page.locator('[data-testid="mark"][data-status="denied"]').click();
  await expect(chip(page)).toContainText("Failed calls of execute_bash");
  await expect(page.getByTestId("reason")).toHaveText("Blocked: permission rule");
  await expect(page.locator('[data-testid="mark"][data-status="failed"]').first()).toHaveAttribute("opacity", "0.3");
  expect(await page.getByTestId("mark").evaluateAll((els) => els.reduce((s, e) => s + Number(e.getAttribute("data-count")), 0))).toBe(5);
});

test("AC-26 ui the chart works from the keyboard", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  const chart = page.getByTestId("context-chart");
  await chart.focus();
  await page.keyboard.press("Home");
  await expect(chart.getByRole("status")).toContainText("Startup");
  await page.keyboard.press("ArrowRight");
  await expect(chart.getByRole("status")).toContainText("Turn 1, request 1");
  await page.keyboard.press("End");
  await expect(chart.getByRole("status")).toContainText("Turn 9");
  await page.keyboard.press("Enter");
  await expect(inspector(page)).toBeVisible();
  await expect(page.getByTestId("insp-close")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(inspector(page)).toHaveCount(0);
  await expect(chart).toBeFocused();
});

test("AC-22 ui a long output shows its start, its heaviest part and its end, then all lines", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  const sizes: number[] = [];
  page.on("response", async (r) => {
    if (r.url().includes("lines=start")) sizes.push((await r.body()).length);
  });
  await page.getByTestId("figure-jump").click();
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

test("AC-22 ui a call is one view: arguments, result, reason, hook and earlier copies", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  await byItem(page);
  await page.getByRole("button", { name: /^Show all/ }).click();
  await row(page, "failed:remote_web_search").getByRole("button").click();
  await expect(page.getByTestId("reasons")).toHaveText("MCP tool not loaded first");
  await expect(page.getByTestId("list-row")).toHaveCount(3);
  await page.getByTestId("list-row").nth(1).getByRole("button").click();
  await expect(page.getByTestId("breadcrumb")).toHaveText("Tool I/Oremote_web_search, failed callsCall 2 of 3");
  await expect(page.getByTestId("reason")).toHaveText("Failed: MCP tool not loaded first");
  await expect(page.getByTestId("insp-arguments")).toContainText("css color-scheme");
  await expect(page.getByTestId("insp-content")).toContainText("has not been loaded yet");
  await page.getByTestId("breadcrumb").getByRole("button", { name: "remote_web_search, failed calls" }).click();
  await expect(page.getByTestId("list-row")).toHaveCount(3);

  await row(page, "call:fs_read src/App.tsx").getByRole("button").click();
  await page.getByTestId("list-row").last().getByRole("button").click();
  await expect(page.getByTestId("same-content")).toContainText("already in the window from turn 1");
  await row(page, "call:fs_write src/App.tsx").getByRole("button").click();
  await expect(page.getByTestId("call-hooks")).toContainText("eslint-PostToolUse completed");
  await expect(inspector(page)).toContainText("The link is inferred");
});

test("AC-22 ui each component has its own view", async ({ page, sample }) => {
  await sample.open(page, SAMPLE_ID);
  await byItem(page);
  await page.getByRole("button", { name: /^Show all/ }).click();
  await row(page, "steering:file:///home/dev/.kiro/steering/coding-standards.md").getByRole("button").click();
  const md = page.getByTestId("markdown");
  await expect(md.locator("h4")).toHaveText("Coding standards");
  await expect(md.locator("strong")).toHaveText("everywhere");
  await expect(md.locator("ol li")).toHaveCount(2);
  await expect(page.getByTestId("loads")).toContainText("Loaded at startup and sent with every request.");
  await row(page, "steering:file:///work/app/.kiro/steering/testing.md").getByRole("button").click();
  await expect(page.getByTestId("loads")).toContainText("Loaded in turn 7.");
  await row(page, "skill:frontend-design").getByRole("button").click();
  await expect(md.locator("h4")).toHaveText("frontend-design");
  await row(page, "hook:eslint-PostToolUse").getByRole("button").click();
  await expect(page.getByTestId("hook-runs").locator("tbody tr")).toHaveCount(2);
  await expect(page.getByTestId("cost")).toHaveText("Size not recorded by Kiro CLI");
  await expect(page.getByTestId("hook-definition")).toContainText("not recorded by Kiro CLI");
  await row(page, "unattributed").getByRole("button").click();
  await expect(page.getByTestId("unattributed-parts")).toContainText("Steering files");
  await row(page, "specs:mcp").getByRole("button").click();
  await page.getByTestId("used-servers").getByRole("button", { name: "docs-server" }).click();
  await expect(page.getByTestId("server-tools")).toContainText("search_docs");
  await expect(page.getByTestId("server-tools")).toContainText("not reported");
  await expect(page.getByTestId("server-note")).toContainText("one spec size for all MCP servers together");
  // The address keeps the open item, and Back returns to the one before.
  await expect(page).toHaveURL(/\/c\/server\/server%3Adocs-server$/);
  await page.goBack();
  await expect(page.getByTestId("used-servers")).toBeVisible();
});

test("AC-10 ui a bar from before a compaction opens the evicted block and says so", async ({ page, sample }) => {
  await sample.open(page, sample.id("f04-compaction"));
  await expect(page.getByTestId("chart-event")).toHaveCount(1);
  await page.locator('[data-testid="bar"][data-big]').click();
  await expect(inspector(page)).toContainText("/work/demo/logs/b.log");
  await expect(inspector(page)).toContainText("no longer in the context window");
  await expect(page.getByTestId("insp-content")).not.toBeEmpty();
});

test("AC-19 ui a live session updates the chart and the list, and the open item stays open", async ({ page, sample }) => {
  const w = sample.writer("f02-tools");
  for (let i = 0; i < 8; i++) await w.next();
  await sample.open(page, w.sessionId);
  await byItem(page);
  await row(page, "call:execute_bash ls -la").getByRole("button").click();
  await expect(page.getByTestId("insp-content")).toContainText("README.md");
  const bars = page.getByTestId("bar");
  const before = await bars.count();
  const total = await page.getByTestId("figure-window").textContent();
  // Watch the open item: its content must never leave the page while the session grows.
  await page.evaluate(() => {
    const s = window as unknown as { __gone: boolean };
    s.__gone = false;
    new MutationObserver(() => {
      if (!document.querySelector("[data-testid=insp-content]")) s.__gone = true;
    }).observe(document.body, { subtree: true, childList: true });
  });
  while (w.remaining > 0) await w.next();
  await expect.poll(() => bars.count(), { timeout: 5000 }).toBeGreaterThan(before);
  await expect(page.getByTestId("figure-window")).not.toHaveText(total!);
  await expect(page.getByTestId("mark").first()).toBeVisible();
  await expect(page.getByTestId("insp-content")).toContainText("README.md");
  expect(await page.evaluate(() => (window as unknown as { __gone: boolean }).__gone)).toBe(false);
});

test("AC-26 ui on a narrow screen the inspector is a sheet at the bottom", async ({ page, sample }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await sample.open(page, SAMPLE_ID);
  await page.getByTestId("consumer").first().getByRole("button").click();
  const box = (await inspector(page).boundingBox())!;
  expect(box.x).toBe(0);
  expect(box.width).toBe(390);
  expect(Math.round(box.y + box.height)).toBe(844);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.locator(".sheet-scrim").click({ position: { x: 100, y: 20 } });
  await expect(inspector(page)).toHaveCount(0);
});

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
