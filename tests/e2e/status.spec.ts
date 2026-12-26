import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect } from "./harness.js";
import { REPO } from "../helpers/live-writer.js";
import { BUILTIN_MANIFEST } from "../../src/core/manifest/builtin.js";

test("AC-24 the stale indicator appears 2 to 3 s after the stream stops and clears on recovery", { tag: "@timing" }, async ({ page, kcv }) => {
  const sid = kcv.id("f02-tools");
  await kcv.open(page, sid);
  const status = page.getByTestId("stream-status");
  await expect(status).not.toHaveAttribute("data-state", "stale");
  // Stop the stream: block the stream route and drop the open connection.
  await page.route("**/stream", (r) => r.abort());
  const stoppedAt = Date.now();
  kcv.app.registry.get(sid)!.endClients();
  await expect(status).toHaveAttribute("data-state", "stale", { timeout: 4000 });
  const after = Date.now() - stoppedAt;
  expect(after).toBeGreaterThanOrEqual(1900);
  expect(after).toBeLessThanOrEqual(3000);
  await expect(status).toHaveText(/Stale/);
  // Recovery: allow the route again; EventSource reconnects by itself.
  await page.unroute("**/stream");
  await expect(status).not.toHaveAttribute("data-state", "stale", { timeout: 5000 });
});

test("AC-24 an idle session is not shown as stale", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f01-single-turn"));
  await page.waitForTimeout(2600);
  const status = page.getByTestId("stream-status");
  await expect(status).toHaveAttribute("data-state", "idle");
  await expect(status).toHaveText(/Idle/);
});

test("AC-26 each block type renders with a distinct color and an icon with a label", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await kcv.details(page, "blocks");
  const legend = page.getByTestId("legend");
  const items = legend.locator(".type-badge");
  const n = await items.count();
  expect(n).toBeGreaterThan(5);
  const seen = new Map<string, string>();
  for (let i = 0; i < n; i++) {
    const it = items.nth(i);
    const type = (await it.getAttribute("data-type"))!;
    const color = await it.locator(".swatch").evaluate((el) => getComputedStyle(el).backgroundColor);
    await expect(it.locator("svg")).toHaveCount(1);
    const label = (await it.locator(".type-label").innerText()).trim();
    expect(label.length).toBeGreaterThan(0);
    for (const [t, c] of seen) expect([type, color]).not.toEqual([t, c]);
    seen.set(type, color);
  }
  expect(new Set(seen.values()).size).toBe(seen.size);
  // Every built-in type has a unique color and a known icon (manifest check).
  expect(new Set(BUILTIN_MANIFEST.types.map((t) => t.color)).size).toBe(BUILTIN_MANIFEST.types.length);
});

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

test("AC-26 the picker and the inspector have no critical accessibility violation", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  // The picker and the inspector.
  await page.getByTestId("open-picker").click();
  let r = await new AxeBuilder({ page }).include("[data-testid=picker]").analyze();
  expect(r.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  const golden = JSON.parse(readFileSync(join(REPO, "fixtures", "golden", "f02-tools.json"), "utf8")) as { checkpoints: { blocks: { id: string; type: string }[] }[] };
  const b = golden.checkpoints.at(-1)!.blocks.find((x) => x.type === "tool.result")!;
  await page.goto(`${kcv.url}#/s/${kcv.id("f02-tools")}/b/${encodeURIComponent(b.id)}`);
  await expect(page.getByTestId("inspector")).toBeVisible();
  r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id} ${v.nodes.map((x) => x.target.join(" ")).join(", ")}`)).toEqual([]);
});

test("AC-26 filters and the inspector work from the keyboard", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await kcv.details(page, "blocks");
  const search = page.getByTestId("filter-text");
  await search.focus();
  await page.keyboard.type("execute_bash");
  await expect(page.getByTestId("filter-summary")).toHaveText(/^8 of 35 blocks/);
  // Move to the first row with the keyboard and open it with Enter.
  const first = page.locator(".row[data-block]").first();
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("inspector")).toBeVisible();
  await expect(page.getByTestId("insp-close")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("inspector")).toHaveCount(0);
  // Clear the filter with the keyboard.
  await kcv.details(page, "blocks");
  await search.focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("filter-summary")).toHaveText(/^35 of 35 blocks/);
});
