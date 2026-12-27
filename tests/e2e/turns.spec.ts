// The turns, the events of the chart, the credits and the sub-agent runs. Expected values come from
// the locked golden files; the page formats them with its own formatters.
import { test, expect } from "./harness.js";
import { golden } from "../helpers/golden.js";
import { fmtChars, fmtCredits, fmtTokens } from "../../src/web/lib/format.js";

const endBlocks = (f: string) => golden(f).checkpoints.find((c) => c.after === "end")!.blocks;

test("AC-29 the page shows ok, failed and denied tool calls, a skill load, a steering inclusion and a sub-agent run for the golden session", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  const g = golden("f02-tools");
  const labels = await page.getByTestId("turn-row").locator(".tl").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!));
  for (const [i, s] of ["ok", "failed", "denied"].entries()) {
    const shown = labels.reduce((sum, l) => sum + Number(l.match(/\d+/g)![i]), 0);
    expect(shown, s).toBe(g.activity.filter((a) => a.kind === "tool" && a.status === s).length);
    expect(shown, s).toBeGreaterThan(0);
  }
  const marks = page.getByTestId("chart-event");
  for (const kind of ["failed", "denied", "skill"]) await expect(marks.and(page.locator(`[data-kind="${kind}"]`)).first(), kind).toBeVisible();
  // Every failed and denied call of the golden file, with its status next to it.
  await page.getByTestId("figure-failed").click();
  const bad = g.activity.filter((a) => a.kind === "tool" && (a.status === "failed" || a.status === "denied"));
  const calls = page.getByTestId("bad-call");
  await expect(calls).toHaveCount(bad.length);
  expect((await calls.locator(".why b").allTextContents()).map((t) => t.toLowerCase()).sort()).toEqual(bad.map((a) => String(a.status)).sort());
  await page.keyboard.press("Escape");
  // The requests of each turn name the skill and the steering file that arrived in it.
  for (const row of await page.getByTestId("turn-row").all()) await row.getByRole("button").first().click();
  const items = page.getByTestId("request-item");
  await expect(items.filter({ hasText: "release-notes" }).first()).toBeVisible();
  await expect(items.filter({ hasText: "conventions.md" }).first()).toBeVisible();

  await page.goto("about:blank");
  await kcv.open(page, kcv.id("f03-subagent"));
  await expect(marks.and(page.locator('[data-kind="sub"]')).first()).toBeVisible();
});

test("AC-11 ui a sub-agent run opens its own ledger with no share of a window", async ({ page, kcv }) => {
  const g = golden("f03-subagent");
  for (const [subId, ledger] of Object.entries(g.subLedgers)) {
    const from = endBlocks("f03-subagent").find((b) => b.meta.subExecutionId === subId)!;
    await page.goto("about:blank");
    await page.goto(`${kcv.url}#/s/${kcv.id("f03-subagent")}/b/${encodeURIComponent(from.id)}`);
    await page.getByTestId("open-run").click();
    const view = page.getByTestId("subagent-view");
    await expect(view).toContainText(subId);
    const rows = view.getByTestId("subagent-row");
    await expect(rows).toHaveCount(ledger.blocks.length);
    expect(await rows.evaluateAll((els) => els.map((e) => [e.getAttribute("data-block"), Number(e.getAttribute("data-chars"))]))).toEqual(ledger.blocks.map((b) => [b.id, b.chars]));
    for (const b of ledger.blocks) await expect(rows.and(page.locator(`[data-block="${b.id}"]`)).locator(".tok")).toHaveText(`${b.provenance.tokens === "estimated" ? "~" : ""}${fmtTokens(b.tokens)}`);
    // The tokens of a run are never better than an estimate (D-94).
    await expect(page.getByTestId("subagent-tokens").locator(".tok")).toHaveAttribute("data-provenance", "estimated");
    await expect(page.getByTestId("subagent-chars")).toHaveText(fmtChars(ledger.blocks.reduce((s, b) => s + b.chars, 0)));
    await expect(page.getByTestId("subagent-blocks")).toHaveText(String(ledger.blocks.length));
    await expect(view).not.toContainText("% of");
    await expect(view).not.toContainText("Of window");
    await expect(page.getByTestId("subagent-note")).toContainText("no context figure and no credits");
    await expect(page.getByTestId("subagent-note")).toContainText(fmtCredits(g.credits!.delegated));
    await expect(page.getByTestId("subagent-model")).not.toHaveText("unknown");
    // A block of the run opens, and Back returns to the run.
    await rows.first().click();
    await expect(page.getByTestId("insp-content")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/u/${subId}/`));
    await page.getByTestId("insp-back").click();
    await expect(view).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(view).toHaveCount(0);
  }
});

test("AC-12 ui each turn shows its credits, window share, requests and model", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f08-switch"));
  const g = golden("f08-switch");
  await expect(page.getByTestId("turn-row")).toHaveCount(1 + g.turns.length);
  for (const t of g.turns) {
    const row = page.locator(`[data-testid="turn-row"][data-turn="${t.index}"]`);
    await expect(row.locator(".c-cr")).toHaveText(fmtCredits(t.credits as number));
    await expect(row.locator(".c-w")).toHaveText(`${(t.contextPct as number).toFixed(1)}%`);
    await row.getByRole("button", { name: /^Inspect/ }).click();
    await expect(page.getByTestId("inspector").locator(".tags")).toContainText(String(t.model));
    await expect(page.getByTestId("inspector").locator(".tags")).toContainText(`${t.requests} request`);
    await page.keyboard.press("Escape");
  }
  await expect(page.getByTestId("session-meta")).toContainText(g.session.effort);
  await expect(page.getByTestId("session-meta")).toContainText(g.session.agent);

  // f02 turn 2 has no credits: the page says so, and never 0.
  await page.goto("about:blank");
  await kcv.open(page, kcv.id("f02-tools"));
  await expect(page.locator('[data-testid="turn-row"][data-turn="2"] .c-cr')).toHaveText("–");
  await expect(page.locator('[data-testid="turn-row"][data-turn="1"] .c-cr')).toHaveText(fmtCredits(0.85));
});

test("AC-12 ui the credits figure opens the credits of each turn and their split", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f08-switch"));
  const g = golden("f08-switch");
  const c = g.credits!;
  await expect(page.getByTestId("figure-credits").locator(".v")).toHaveText(fmtCredits(c.total));
  await expect(page.getByTestId("top-credits")).toHaveText(`${fmtCredits(c.total)} credits`);
  await page.getByTestId("figure-credits").click();
  await expect(page.getByTestId("credit-split")).toHaveText(`Main ${fmtCredits(c.main)}, delegated ${fmtCredits(c.delegated)}, auxiliary ${fmtCredits(c.auxiliary)}`);
  await expect(page.getByTestId("credit-row").locator(".v")).toHaveText(g.turns.filter((t) => t.credits !== null).map((t) => fmtCredits(t.credits as number)));
});
