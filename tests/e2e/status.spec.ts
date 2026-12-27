import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect } from "./harness.js";
import { REPO } from "../helpers/live-writer.js";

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

test("AC-26 each harness part has its own color and a label, and each block type has a label", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const parts = await page.getByTestId("legend").getByRole("button").evaluateAll((els) => els.map((e) => ({ label: e.textContent!.trim(), part: e.getAttribute("data-part")!, color: getComputedStyle(e.querySelector(".sw")!).backgroundColor })));
    expect(parts.length).toBeGreaterThan(5);
    for (const p of parts) expect(p.label.startsWith(p.part)).toBe(true);
    expect(new Set(parts.map((p) => p.color)).size).toBe(parts.length);
  }
  await kcv.showAll(page);
  for (const type of await page.getByTestId("table-row").locator("td:nth-child(4)").allTextContents()) expect(type.trim()).not.toBe("");
});

test("AC-26 a failure has a shape and a word, not only a color", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await kcv.showAll(page);
  for (const kind of ["failed", "denied"]) {
    const cell = page.getByTestId("table-row").locator(`[data-status="${kind}"]`).first();
    await expect(cell).toContainText(kind);
    await expect(cell.locator(`svg[data-kind="${kind}"]`)).toHaveCount(1);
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
  await expect(page.getByTestId("insp-content")).toBeVisible();
  r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id} ${v.nodes.map((x) => x.target.join(" ")).join(", ")}`)).toEqual([]);
});

test("AC-26 filters, the table and the inspector work from the keyboard", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  const count = page.getByTestId("block-count");
  const all = await count.textContent();
  await page.getByTestId("legend").locator('[data-part="Tool output"]').press("Enter");
  await expect(count).not.toHaveText(all!);
  await expect(page.getByTestId("insp-close")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("legend").locator('[data-part="Tool output"]')).toBeFocused();
  const first = page.getByTestId("table-row").first().getByRole("button");
  await first.press("Enter");
  await expect(page.getByTestId("insp-content")).toBeVisible();
  await expect(page.getByTestId("insp-close")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("inspector")).toHaveAttribute("data-open", "false");
  await expect(first).toBeFocused();
  await page.getByTestId("filter-chip").press("Enter");
  await expect(count).toHaveText(all!);
});

test("AC-26 a closed inspector is out of the tab order, and every focused control shows a ring", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await expect(page.getByTestId("inspector")).toHaveAttribute("inert", "");
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const f = await page.evaluate(() => {
      const e = document.activeElement!;
      const s = getComputedStyle(e);
      return { name: `${e.tagName} ${e.getAttribute("class")} ${e.textContent?.slice(0, 20)}`, body: e === document.body, ring: (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none", inspector: !!e.closest("[data-testid=inspector]") };
    });
    expect(f.inspector, f.name).toBe(false);
    if (!f.body) expect(f.ring, f.name).toBe(true);
  }
});
