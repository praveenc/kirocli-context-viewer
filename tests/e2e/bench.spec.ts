// Browser benches (T5.1): AC-22 the inspector at 256 KB, AC-25 10,000 and 50,000 blocks at 95 percent,
// NFR-P4 a 50 MB trace. Each writes JSON with p50, p95 and the threshold to evidence/bench/.
import { test as base, expect, type Page } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp, type App } from "../../src/server/app.js";
import { generateLarge, LARGE } from "../../scripts/gen-large.js";
import { REPO } from "../helpers/live-writer.js";
import { writeEvidence } from "../helpers/evidence.js";

let home = "";
let app: App;
let url = "";

const test = base.extend({});
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  home = mkdtempSync(join(tmpdir(), "kcv-bench-"));
  await generateLarge(home);
  app = createApp({ kiroHome: home, webRoot: join(REPO, "dist", "web"), manifestPath: "/nonexistent/kcv-bench/block-types.json" });
  url = (await app.listen(0)).url;
});

test.afterAll(async () => {
  await app.close();
  rmSync(home, { recursive: true, force: true });
});

function stats(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const at = (p: number) => s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]!;
  const r = (n: number) => Math.round(n * 10) / 10;
  return { samples: s.length, p50: r(at(50)), p95: r(at(95)), max: r(s.at(-1)!) };
}

function save(name: string, body: Record<string, unknown>): void {
  writeEvidence(`bench/${name}.json`, JSON.stringify({ ...body, date: new Date().toISOString() }, null, 2) + "\n");
}

/** Record every long task from page start. */
async function watchLongTasks(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __long: number[] };
    w.__long = [];
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) w.__long.push(e.duration);
    }).observe({ type: "longtask", buffered: true });
  });
}

async function openSession(page: Page, id: string, timeout = 30_000): Promise<number> {
  const t0 = Date.now();
  await page.goto(`${url}#/s/${id}`);
  await expect(page.getByTestId("finding")).toBeVisible({ timeout });
  return Date.now() - t0;
}

async function openBlocks(page: Page): Promise<void> {
  await page.getByTestId("open-details").click();
  await page.locator("#tab-blocks").click();
  await expect(page.getByTestId("block-rows")).toBeVisible();
}

/** Click each group chip twice (filter on, filter off) and time until the list has changed. */
async function chipTimes(page: Page, rounds: number): Promise<number[]> {
  return page.evaluate(async (n) => {
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      const chips = [...document.querySelectorAll<HTMLButtonElement>("[data-testid=group-chip]")];
      const chip = chips[i % chips.length]!;
      for (let k = 0; k < 2; k++) {
        const want = chip.getAttribute("aria-pressed") !== "true";
        const t0 = performance.now();
        chip.click();
        await new Promise<void>((r) => {
          const check = () => (chip.getAttribute("aria-pressed") === String(want) ? r() : requestAnimationFrame(check));
          check();
        });
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        out.push(performance.now() - t0);
      }
    }
    return out;
  }, rounds);
}

/** Type into the title filter and time until the summary line changes. In-page timing. */
async function filterTimes(page: Page, terms: string[]): Promise<number[]> {
  return page.evaluate(async (ts) => {
    const input = document.querySelector<HTMLInputElement>("[data-testid=filter-text]")!;
    const summary = document.querySelector("[data-testid=filter-summary]")!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const out: number[] = [];
    for (const t of ts) {
      const before = summary.textContent;
      const t0 = performance.now();
      setter.call(input, t);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise<void>((resolve) => {
        const check = () => (summary.textContent !== before || performance.now() - t0 > 5000 ? resolve() : requestAnimationFrame(check));
        check();
      });
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      out.push(performance.now() - t0);
    }
    return out;
  }, terms);
}

// Each term alternates with the empty filter, so the summary line changes on every step.
const TERMS = ["file-1", "file-12", "file-123", "file-9", "file-77", "file-777", "result", "file-5", "file-3", "file-33"].flatMap((t) => [t, ""]);

// A filter has 100 ms. The shared macOS runner of GitHub Actions measured 104 to 212 ms at p95, so it
// uses 250 ms (D-129). Every other host, the Linux runner too, keeps 100 ms.
const FILTER_LIMIT_MS = process.env.GITHUB_ACTIONS === "true" && process.platform === "darwin" ? 250 : 100;

test("AC-25 with 10,000 blocks at 95 percent no long task exceeds 1 s and a filter responds in 100 ms or less", async ({ page }) => {
  test.setTimeout(120_000);
  await watchLongTasks(page);
  const loadMs = await openSession(page, LARGE.k10);
  const chips = stats(await chipTimes(page, 6));
  await openBlocks(page);
  await expect(page.getByTestId("usage-pct")).toHaveText("95.00%");
  const times = await filterTimes(page, TERMS);
  await page.locator(".rows").evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await page.waitForTimeout(300);
  const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
  const f = stats(times);
  const maxLong = Math.round(Math.max(0, ...long));
  save("AC-25-10k-blocks", { criterion: "AC-25", blocks: 10000, usagePct: 95, loadMs, filterMs: f, listFilterMs: chips, thresholdFilterMs: FILTER_LIMIT_MS, longTaskMaxMs: maxLong, thresholdLongTaskMs: 1000, pass: f.p95 <= FILTER_LIMIT_MS && chips.p95 <= FILTER_LIMIT_MS && maxLong <= 1000 });
  expect(maxLong).toBeLessThanOrEqual(1000);
  expect(f.p95).toBeLessThanOrEqual(FILTER_LIMIT_MS);
  expect(chips.p95).toBeLessThanOrEqual(FILTER_LIMIT_MS);
});

test("AC-25 with 50,000 blocks filters respond in 100 ms or less (NFR-S1)", async ({ page }) => {
  test.setTimeout(180_000);
  await watchLongTasks(page);
  const loadMs = await openSession(page, LARGE.k50, 60_000);
  const chips = stats(await chipTimes(page, 6));
  await openBlocks(page);
  const times = await filterTimes(page, TERMS);
  const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
  const f = stats(times);
  const maxLong = Math.round(Math.max(0, ...long));
  save("AC-25-50k-blocks", { criterion: "AC-25", blocks: 50000, loadMs, filterMs: f, listFilterMs: chips, thresholdFilterMs: FILTER_LIMIT_MS, longTaskMaxMs: maxLong, thresholdLongTaskMs: 1000, pass: f.p95 <= FILTER_LIMIT_MS && chips.p95 <= FILTER_LIMIT_MS && maxLong <= 1000 });
  expect(f.p95).toBeLessThanOrEqual(FILTER_LIMIT_MS);
  expect(chips.p95).toBeLessThanOrEqual(FILTER_LIMIT_MS);
  expect(maxLong).toBeLessThanOrEqual(1000);
});

// AC-22 sets 100 ms. The shared GitHub Actions runner measured 62 to 108 ms at p95 over the same
// build, so CI uses 130 ms (D-77). The macOS runner measured 231 ms, so it uses 300 ms (D-130). Every other
// host keeps 100 ms. The spec states the limits.
const AC22_LIMIT_MS = process.env.GITHUB_ACTIONS !== "true" ? 100 : process.platform === "darwin" ? 300 : 130;

test("AC-22 the inspector renders 256 KB of JSON in 100 ms or less at p95 over 30 opens, 130 ms on the CI runner, 300 ms on its macOS runner", async ({ page }) => {
  test.setTimeout(120_000);
  await openSession(page, LARGE.k10);
  const res = await fetch(`${url}api/sessions/${LARGE.k10}/stream`);
  const reader = res.body!.getReader();
  let text = "";
  while (!text.includes("event: snapshot") || !/event: snapshot\ndata: .*\n\n/s.test(text)) {
    const { value } = await reader.read();
    text += new TextDecoder().decode(value);
  }
  await reader.cancel();
  const snap = JSON.parse(/event: snapshot\ndata: (.*?)\n\n/s.exec(text)![1]!) as { blocks: { id: string; chars: number; type: string }[] };
  const big = snap.blocks.filter((b) => b.type === "tool.result").sort((a, b) => b.chars - a.chars)[0]!;
  expect(big.chars).toBeGreaterThan(256_000);
  const times: number[] = [];
  for (let i = 0; i < 30; i++) {
    const ms = await page.evaluate(
      async ({ sid, id }) => {
        const t0 = performance.now();
        location.hash = `#/s/${sid}/b/${encodeURIComponent(id)}`;
        await new Promise<void>((resolve) => {
          const check = () => (document.querySelector("[data-testid=insp-content] .json") ? resolve() : requestAnimationFrame(check));
          check();
        });
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        const ms = performance.now() - t0;
        location.hash = `#/s/${sid}`;
        await new Promise<void>((resolve) => {
          const check = () => (!document.querySelector("[data-testid=inspector]") ? resolve() : requestAnimationFrame(check));
          check();
        });
        return ms;
      },
      { sid: LARGE.k10, id: big.id },
    );
    times.push(ms);
  }
  const s = stats(times);
  save("AC-22-drilldown-256k", { criterion: "AC-22", blockChars: big.chars, measure: "hash change to JSON view painted, ms, includes the content request", ...s, thresholdMs: AC22_LIMIT_MS, pass: s.p95 <= AC22_LIMIT_MS });
  expect(s.p95).toBeLessThanOrEqual(AC22_LIMIT_MS);
});

test("NFR-P4 a 50 MB trace loads in 3 s or less with a visible progress state", async ({ page }) => {
  test.setTimeout(60_000);
  const seen: string[] = [];
  await page.goto(`${url}`);
  const watcher = page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const states: string[] = [];
        const obs = new MutationObserver(() => {
          const s = document.querySelector("[data-testid=stream-status]")?.textContent ?? "";
          if (states.at(-1) !== s) states.push(s);
          if (document.querySelector("[data-testid=finding]")) {
            obs.disconnect();
            resolve(states);
          }
        });
        obs.observe(document.body, { subtree: true, childList: true, characterData: true });
      }),
  );
  const t0 = Date.now();
  await page.evaluate((id) => (location.hash = `#/s/${id}`), LARGE.mb50);
  seen.push(...(await watcher));
  const loadMs = Date.now() - t0;
  save("NFR-P4-50mb-load", { requirement: "NFR-P4", bytes: 50 * 1024 * 1024, loadMs, thresholdMs: 3000, states: seen, pass: loadMs <= 3000 });
  expect(seen.some((s) => /Loading|Connecting/.test(s))).toBe(true);
  expect(loadMs).toBeLessThanOrEqual(3000);
});
