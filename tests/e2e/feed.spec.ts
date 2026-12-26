// End-to-end checks for the activity feed, startup budget, timeline, turns and sub-agent view.
// Expected values come from the locked golden files; the UI formats them with its own formatters.
import { test, expect } from "./harness.js";
import { golden } from "../helpers/golden.js";
import { fmtCredits, fmtInt, fmtMs, fmtPct, fmtTokens } from "../../src/web/lib/format.js";

const STATUS = { ok: "ok", failed: "failed", denied: "denied", missing: "missing", pending: "pending" } as const;

function endBlocks(f: string) {
  return golden(f).checkpoints.find((c) => c.after === "end")!.blocks;
}


/** A cell holds its value, then an optional provenance tag. */
const startsWith = (v: string) => new RegExp("^" + v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(\\s|$)");

test("AC-27 the startup budget lists every always-on block of the golden session with the right sizes", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f01-single-turn"));
  await kcv.details(page, "startup");
  const want = endBlocks("f01-single-turn")
    .filter((b) => b.group === "always-on" && b.inWindow && b.scope === "main")
    .sort((a, b) => b.tokens - a.tokens);
  expect(want.length).toBeGreaterThan(5);
  const rows = page.getByTestId("startup-row");
  await expect(rows).toHaveCount(want.length);
  expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-block")))).toEqual(want.map((b) => b.id));
  for (const b of want) {
    const row = page.locator(`[data-testid="startup-row"][data-block="${b.id}"]`);
    await expect(row).toHaveAttribute("data-chars", String(b.chars));
    const cells = row.locator("td");
    await expect(cells.nth(1).locator(".num-value")).toHaveText(fmtInt(b.chars));
    await expect(cells.nth(2).locator(".num-value")).toHaveText(fmtTokens(b.tokens));
    await expect(cells.nth(1).locator(".prov")).toHaveAttribute("data-provenance", b.provenance.chars);
    await expect(cells.nth(2).locator(".prov")).toHaveAttribute("data-provenance", b.provenance.tokens);
    await expect(cells.nth(3)).toHaveText(startsWith(fmtPct(b.pctOfWindow)));
  }
  const total = page.getByTestId("startup-total");
  await expect(total.locator("td").nth(1).locator(".num-value")).toHaveText(fmtInt(want.reduce((s, b) => s + b.chars, 0)));
  await expect(total.locator("td").nth(2).locator(".num-value")).toHaveText(fmtTokens(want.reduce((s, b) => s + b.tokens, 0)));
  await expect(page.getByTestId("startup-preview")).toHaveCount(0);
});

test("AC-27 a first-turn session shows a labeled preview from an earlier session", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f06-first-turn"));
  await kcv.details(page, "startup");
  const preview = page.getByTestId("startup-preview");
  await expect(preview).toBeVisible();
  await expect(preview.getByRole("heading", { name: "Preview from an earlier session (estimated)" })).toBeVisible();
  const api = await page.request.get(new URL(`/api/sessions/${kcv.id("f06-first-turn")}/preview`, kcv.url).href);
  const body = (await api.json()) as { preview: { sourceTitle: string; blocks: { id: string }[] } };
  expect(body.preview.blocks.length).toBeGreaterThan(0);
  await expect(page.getByTestId("startup-preview-source")).toHaveText(body.preview.sourceTitle);
  const rows = preview.getByTestId("startup-preview-row");
  await expect(rows).toHaveCount(body.preview.blocks.length);
  // every number in the preview carries the estimated label
  const nums = await rows.locator(".num").count();
  expect(nums).toBe(body.preview.blocks.length * 3);
  await expect(rows.locator(".prov:not([data-provenance='estimated'])")).toHaveCount(0);
});

function toWant(a: Record<string, unknown>): string {
  return `${a.kind}|${a.tool ?? a.name ?? a.agent ?? ""}|${a.status ?? ""}`;
}

async function feedRows(page: import("@playwright/test").Page): Promise<string[]> {
  return page.getByTestId("activity-item").evaluateAll((els) =>
    els.map((e) => `${e.getAttribute("data-kind")}|${e.querySelector("[data-testid='activity-name']")?.textContent ?? ""}|${e.getAttribute("data-status") ?? ""}`),
  );
}

test("AC-29 the activity feed shows pass, fail and denied tool calls, a skill load, a steering inclusion and a sub-agent run for the golden session", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await kcv.details(page, "activity");
  const g2 = golden("f02-tools").activity;
  await expect(page.getByTestId("activity-item")).toHaveCount(g2.length);
  // newest first
  const got = await feedRows(page);
  expect(got.reverse()).toEqual(g2.map(toWant));
  const statuses = new Set(g2.filter((a) => a.kind === "tool").map((a) => a.status));
  for (const s of [STATUS.ok, STATUS.failed, STATUS.denied]) {
    expect(statuses.has(s)).toBe(true);
    await expect(page.locator(`[data-testid="activity-item"][data-kind="tool"][data-status="${s}"]`).first()).toBeVisible();
  }
  await expect(page.locator(`[data-testid="activity-item"][data-kind="tool"][data-status="failed"] .badge`).first()).toHaveText("fail");
  await expect(page.locator(`[data-testid="activity-item"][data-kind="tool"][data-status="denied"] .badge`).first()).toHaveText("denied");
  await expect(page.locator(`[data-testid="activity-item"][data-kind="tool"][data-status="missing"] .badge`).first()).toHaveText("no result");
  await expect(page.locator(`[data-testid="activity-item"][data-kind="skill"]`)).toContainText("release-notes");
  await expect(page.locator(`[data-testid="activity-item"][data-kind="steering"]`)).toContainText("conventions.md");
  // clicking an item opens it in the inspector: a skill as a component, a call as a block
  await page.locator(`[data-testid="activity-item"][data-kind="skill"] button.fd-main`).click();
  await expect(page).toHaveURL(/#\/s\/sess_[^/]+\/c\/item\/skill/);
  await expect(page.getByTestId("inspector")).toContainText("release-notes");
  await kcv.details(page, "activity");
  await page.locator(`[data-testid="activity-item"][data-kind="tool"] button.fd-main`).first().click();
  await expect(page).toHaveURL(/#\/s\/sess_[^/]+\/b\//);

  await page.goto("about:blank");
  await kcv.open(page, kcv.id("f03-subagent"));
  await kcv.details(page, "activity");
  const g3 = golden("f03-subagent").activity;
  expect((await feedRows(page)).reverse()).toEqual(g3.map(toWant));
  await expect(page.locator(`[data-testid="activity-item"][data-kind="subagent_start"]`)).toHaveCount(2);
  await expect(page.locator(`[data-testid="activity-item"][data-kind="subagent_end"][data-status="failed"]`)).toContainText("demo-checker");
});

test("AC-10 ui the timeline shows the compaction and the placeholder 20", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f04-compaction"));
  await kcv.details(page, "turns");
  const g = golden("f04-compaction");
  const timeline = page.getByTestId("timeline");
  await expect(timeline).toBeVisible();
  await expect(timeline.locator("svg")).toHaveAttribute("aria-label", /compactions/);
  await expect(page.getByTestId("marker-compaction")).toHaveCount(g.activity.filter((a) => a.kind === "compaction").length);
  await expect(page.getByTestId("marker-compaction")).toBeVisible();
  await expect(page.getByTestId("marker-compaction").first()).toHaveClass(/marker-compaction/);
  await expect(page.getByTestId("placeholder")).toHaveCount(1);
  await expect(page.getByTestId("placeholder")).toBeVisible();
  await expect(page.getByTestId("placeholder").locator("title")).toContainText("placeholder 20");
  await expect(page.getByTestId("marker-turn")).toHaveCount(g.turns.length);
  // the text alternative names the placeholder and the compaction
  const text = page.getByTestId("timeline-text");
  await expect(text).toContainText("Compaction in turn");
  await expect(text).toContainText("placeholder 20");
  // the usage figures before the compaction are the golden end-of-turn values
  await expect(text).toContainText(fmtPct(g.turns[0]!.contextPct as number));
  await expect(text).toContainText(fmtPct(g.turns[1]!.contextPct as number));
});

test("AC-11 ui a sub-agent run opens its own ledger with no window gauge", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f03-subagent"));
  await kcv.details(page, "activity");
  const g = golden("f03-subagent");
  const credits = g.credits!;
  for (const [subId, ledger] of Object.entries(g.subLedgers)) {
    const btn = page.locator(`button[data-sub="${subId}"]`).first();
    await btn.click();
    const view = page.getByTestId("subagent-view");
    await expect(view).toBeVisible();
    await expect(view).toHaveAttribute("role", "dialog");
    await expect(view).toContainText(subId);
    await expect(page.getByTestId("subagent-row")).toHaveCount(ledger.blocks.length);
    expect(await page.getByTestId("subagent-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-block")))).toEqual(ledger.blocks.map((b) => b.id));
    for (const b of ledger.blocks) {
      const row = view.locator(`[data-testid="subagent-row"][data-block="${b.id}"]`);
      await expect(row).toHaveAttribute("data-chars", String(b.chars));
      await expect(row.locator("td").nth(3).locator(".num-value")).toHaveText(fmtInt(b.chars));
      await expect(row.locator("td").nth(4).locator(".num-value")).toHaveText(fmtTokens(b.tokens));
      await expect(row.locator("td").nth(4).locator(".prov")).toHaveAttribute("data-provenance", /estimated|derived/);
    }
    await expect(page.getByTestId("subagent-blocks")).toHaveText(String(ledger.blocks.length));
    // no gauge and no percentage of window
    await expect(view.locator(".wbar")).toHaveCount(0);
    await expect(view.getByText(/% of window/i)).toHaveCount(0);
    await expect(view.getByRole("columnheader")).toHaveText(["Type", "Title", "Status", "Characters", "Est. tokens"]);
    await expect(page.getByTestId("subagent-note")).toContainText("no context figure and no credits");
    await expect(page.getByTestId("subagent-note")).toContainText(fmtCredits(credits.delegated));
    await expect(page.getByTestId("subagent-model")).not.toHaveText("unknown");
    // a child row opens in the inspector, and the run steps aside until it closes
    const first = ledger.blocks[0]!;
    await view.locator(`[data-testid="subagent-row"][data-block="${first.id}"] button`).click();
    await expect(page).toHaveURL(new RegExp(`#/s/${kcv.id("f03-subagent")}/b/`));
    await expect(page.getByTestId("inspector")).toBeVisible();
    await expect(view).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("inspector")).toHaveCount(0);
    await expect(view).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("subagent-view")).toHaveCount(0);
    await kcv.details(page, "activity");
  }
  // the close button works too
  await page.locator(`button[data-sub]`).first().click();
  await expect(page.getByTestId("subagent-view")).toBeVisible();
  await page.getByTestId("subagent-close").click();
  await expect(page.getByTestId("subagent-view")).toHaveCount(0);
});

test("AC-12 ui turns show credits, model, effort and requests, and the timeline shows the switches", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f08-switch"));
  await kcv.details(page, "turns");
  const g = golden("f08-switch");
  const rows = page.getByTestId("turn-row");
  await expect(rows).toHaveCount(3);
  for (const t of g.turns) {
    const row = page.locator(`[data-testid="turn-row"][data-turn="${t.index}"]`);
    await expect(row.locator('[data-col="model"]')).toContainText(String(t.model));
    await expect(row.locator('[data-col="agent"]')).toContainText(String(t.agent));
    await expect(row.locator('[data-col="effort"]')).toHaveText(g.session.effort);
    await expect(row.locator('[data-col="requests"]')).toHaveText(startsWith(String(t.requests)));
    await expect(row.locator('[data-col="credits"]')).toHaveText(startsWith(fmtCredits(t.credits as number)));
    await expect(row.locator('[data-col="context"]')).toHaveText(startsWith(fmtPct(t.contextPct as number)));
    await expect(row.locator('[data-col="approval"]')).toHaveText(startsWith(fmtMs(t.approvalWaitMs as number)));
    await expect(row.locator('[data-col="stop"]')).toHaveText(String(t.stopReason));
  }
  // switch markers: in the timeline and in the turn rows
  await expect(page.getByTestId("marker-model")).toHaveCount(1);
  await expect(page.getByTestId("marker-agent")).toHaveCount(1);
  await expect(page.getByTestId("marker-model").locator("title")).toContainText("claude-opus-5.5 to claude-sonnet-5.5");
  await expect(page.getByTestId("marker-agent").locator("title")).toContainText("demo-builder to demo-reviewer");
  await expect(page.getByTestId("marker-model")).toHaveClass(/marker-model/);
  await expect(page.getByTestId("marker-agent")).toHaveClass(/marker-agent/);
  await expect(page.locator('[data-testid="turn-row"][data-turn="2"] [data-testid="turn-switch"][data-kind="model"]')).toBeVisible();
  await expect(page.locator('[data-testid="turn-row"][data-turn="3"] [data-testid="turn-switch"][data-kind="agent"]')).toBeVisible();
  await expect(page.getByTestId("turn-switch")).toHaveCount(2);

  // f02 turn 2 has no credits: the table says unknown, never 0
  await page.goto("about:blank");
  await kcv.open(page, kcv.id("f02-tools"));
  await kcv.details(page, "turns");
  const t2 = page.locator('[data-testid="turn-row"][data-turn="2"]');
  await expect(t2.locator('[data-col="credits"]')).toHaveText("unknown");
  await expect(t2.locator('[data-col="approval"]')).toHaveText(startsWith(fmtMs(3200)));
  await expect(page.locator('[data-testid="turn-row"][data-turn="1"] [data-col="credits"]')).toHaveText(startsWith(fmtCredits(0.85)));
  await expect(page.locator('[data-testid="turn-row"][data-turn="1"] [data-col="tools"]')).toContainText("pass");
});

test("AC-12 ui the timeline shows the credits of each model request, and they add up to the turn credits", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f08-switch"));
  await kcv.details(page, "turns");
  const g = golden("f08-switch");
  await expect(page.getByTestId("credit-strip")).toBeVisible();
  await expect(page.getByTestId("credit-legend").locator("[data-provenance]")).toHaveAttribute("data-provenance", "derived");
  const bars = page.getByTestId("credit-bar");
  await expect(bars).not.toHaveCount(0);
  const got = await bars.evaluateAll((els) => els.map((e) => ({ turn: Number(e.getAttribute("data-turn")), c: Number(e.getAttribute("data-credits")) })));
  for (const t of g.turns) {
    if (t.credits === null) continue;
    const sum = got.filter((b) => b.turn === t.index).reduce((a, b) => a + b.c, 0);
    expect(sum).toBeCloseTo(t.credits as number, 6);
  }
  await expect(bars.first().locator("title")).toContainText("credits");
  await expect(page.getByTestId("timeline-text").locator("th")).toContainText(["Request", "Turn", "Context used", "Credits"]);

  // a session with no creditSplit has no credit strip
  await page.goto("about:blank");
  await kcv.open(page, kcv.id("f07-drift"));
  await kcv.details(page, "turns");
  await expect(page.getByTestId("timeline")).toBeVisible();
  await expect(page.getByTestId("credit-strip")).toHaveCount(0);
});

test("AC-27 the startup budget shows the first-anchor sizes after later turns change them", async ({ page, kcv }) => {
  const { BUILTIN } = await import("../../src/core/manifest/index.js");
  const { loadSessionDir } = await import("../../src/core/ledger/load.js");
  const { view } = await import("../../src/core/ledger/ledger.js");
  const { fixtureDir } = await import("../helpers/live-writer.js");
  const v = view(loadSessionDir(fixtureDir("f04-compaction"), { manifest: BUILTIN }));
  const want = v.startup!.blocks.reduce((a, b) => a + b.tokens, 0);
  const endNow = v.blocks.filter((b) => b.inWindow && b.group === "always-on").reduce((a, b) => a + b.tokens, 0);
  await kcv.open(page, kcv.id("f04-compaction"));
  await kcv.details(page, "startup");
  const total = page.getByTestId("startup-total");
  await page.locator("#tab-blocks").click();
  await page.getByTestId("details").getByTestId("number-unit").getByRole("button", { name: "Raw" }).click();
  await page.locator("#tab-startup").click();
  await expect(total).toContainText(Math.round(want).toLocaleString("en-US"));
  await expect(total).not.toContainText(Math.round(endNow).toLocaleString("en-US"));
  await expect(page.getByTestId("startup-basis")).toContainText("first anchor");
});

test("AC-12 ui a request count kiro-cli did not write is tagged derived (#39)", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f09-secrets"));
  await kcv.details(page, "turns");
  await expect(page.locator('#turns td[data-col="requests"] [data-provenance]').first()).toHaveAttribute("data-provenance", "derived");
  await page.goto("about:blank");
  await kcv.open(page, kcv.id("f02-tools"));
  await kcv.details(page, "turns");
  for (const p of await page.locator('#turns td[data-col="requests"] [data-provenance]').evaluateAll((els) => els.map((e) => e.getAttribute("data-provenance")))) expect(p).toBe("reported");
});

test("AC-11 ui the sub-agent summary uses the weakest tag of its rows (#47)", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f03-subagent"));
  await kcv.details(page, "activity");
  await page.getByRole("button", { name: "Open run" }).first().click();
  const view = page.locator(".drawer.fd-sub");
  await expect(view.locator("tbody tr").first()).toBeVisible();
  for (const [col, cell] of [["chars", 0], ["tokens", 1]] as const) {
    const rows = await view.locator("tbody tr").evaluateAll((trs, i) => trs.map((tr) => tr.querySelectorAll("[data-provenance]")[i]?.getAttribute("data-provenance")), cell);
    const want = rows.includes("estimated") ? "estimated" : rows.includes("derived") ? "derived" : "reported";
    await expect(view.getByTestId(`subagent-${col}`).locator("[data-provenance]")).toHaveAttribute("data-provenance", want);
  }
});
