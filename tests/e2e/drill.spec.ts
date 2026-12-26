import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { test, expect } from "./harness.js";
import { REPO } from "../helpers/live-writer.js";

interface GBlock { id: string; type: string; pctOfWindow: number; pctOfUsed: number; provenance: { chars: string; tokens: string }; meta: Record<string, unknown> }
interface Golden { sessionId: string; checkpoints: { after: unknown; blocks: GBlock[] }[] }

function golden(name: string): Golden {
  return JSON.parse(readFileSync(join(REPO, "fixtures", "golden", `${name}.json`), "utf8")) as Golden;
}
const pct = (n: number): string => (n < 0.01 ? "<0.01%" : `${n.toFixed(2)}%`);
const open = (page: Page, url: string, sid: string, id: string): Promise<unknown> => page.goto(`${url}#/s/${sid}/b/${encodeURIComponent(id)}`);

test("AC-22 the inspector opens on content, with percentages and provenance in the block details", async ({ page, kcv }) => {
  const g = golden("f02-tools");
  const end = g.checkpoints.find((c) => c.after === "end")!;
  const b = end.blocks.find((x) => x.id === "m:8336")!;
  const sid = kcv.id("f02-tools");
  await kcv.open(page, sid);
  await open(page, kcv.url, sid, b.id);
  const dd = page.getByTestId("inspector");
  await expect(dd).toBeVisible();
  await expect(page.getByTestId("insp-content").locator("pre, .json").first()).not.toBeEmpty();
  await expect(page.getByTestId("insp-pct-window").last()).toBeHidden();
  await expect(page.getByTestId("insp-close")).toBeFocused();
  await page.getByTestId("block-details").last().locator("summary").click();
  await expect(page.getByTestId("insp-pct-window").last()).toHaveText(pct(b.pctOfWindow));
  await expect(page.getByTestId("insp-pct-used").last()).toHaveText(pct(b.pctOfUsed));
  await expect(page.getByTestId("insp-chars").last()).toContainText("(derived)");
  await expect(page.getByTestId("insp-tokens").last()).toContainText("(estimated)");
  await expect(dd.getByText("docs-server::fetch_page").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dd).toHaveCount(0);
  expect(page.url()).not.toContain("/b/");
});

async function findSecretBlock(page: Page, sid: string): Promise<{ id: string; secret: string }> {
  const secrets = (JSON.parse(readFileSync(join(REPO, "fixtures", "secrets.json"), "utf8")) as { secrets: { value: string }[] }).secrets.map((s) => s.value);
  return page.evaluate(
    async ({ sid, secrets }) => {
      const snap = await new Promise<{ blocks: { id: string; type: string; ref?: unknown }[] }>((res) => {
        const es = new EventSource(`/api/sessions/${sid}/stream`);
        es.addEventListener("snapshot", (e) => {
          es.close();
          res(JSON.parse((e as MessageEvent<string>).data));
        });
      });
      for (const b of snap.blocks) {
        if (b.type !== "tool.result" || !b.ref) continue;
        const u = `/api/sessions/${sid}/blocks/${encodeURIComponent(b.id)}`;
        const m = (await (await fetch(u)).json()) as { contentType: string; redacted: boolean };
        if (m.contentType !== "json" || !m.redacted) continue;
        const r = (await (await fetch(u + "?reveal=1", { headers: { "X-KCV-Reveal": "1" } })).json()) as { content: string };
        const s = secrets.find((v) => r.content.includes(v) && !v.startsWith("AKIA") && !v.startsWith("wJal"));
        if (s) return { id: b.id, secret: s };
      }
      throw new Error("no JSON tool.result block with a secret");
    },
    { sid, secrets },
  );
}

test("AC-22 secrets are masked until reveal and reveal shows the original", async ({ page, kcv }) => {
  const sid = kcv.id("f09-secrets");
  await kcv.open(page, sid);
  const { id, secret } = await findSecretBlock(page, sid);
  await open(page, kcv.url, sid, id);
  const dd = page.getByTestId("inspector");
  await expect(page.getByTestId("insp-content").locator(".json")).toBeVisible();
  await expect(dd.locator(".redacted-mark").first()).toBeVisible();
  await expect(dd).not.toContainText(secret);
  await page.getByTestId("insp-content").getByTestId("reveal").click();
  await expect(dd).toContainText(secret);
  await expect(page.getByTestId("insp-content").getByTestId("reveal")).toHaveCount(0);
});

test("AC-22 the spill file opens from the inspector", async ({ page, kcv }) => {
  const sid = kcv.id("f02-tools");
  await kcv.open(page, sid);
  const id = await page.evaluate(async (sid) => {
    const snap = await new Promise<{ blocks: { id: string; meta: Record<string, unknown> }[] }>((res) => {
      const es = new EventSource(`/api/sessions/${sid}/stream`);
      es.addEventListener("snapshot", (e) => {
        es.close();
        res(JSON.parse((e as MessageEvent<string>).data));
      });
    });
    return snap.blocks.find((b) => b.meta.spill)!.id;
  }, sid);
  await open(page, kcv.url, sid, id);
  await page.getByTestId("open-spill").click();
  const spill = page.getByTestId("spill");
  await expect(spill).toContainText("ribbon violet timber");
  await expect(spill).toContainText("not in the window");
});

test("AC-23 the JSON view wraps long values at 120 characters in the browser", async ({ page, kcv }) => {
  const g = golden("f02-tools");
  const b = g.checkpoints.find((c) => c.after === "end")!.blocks.find((x) => x.id === "m:8336")!;
  const sid = kcv.id("f02-tools");
  const long = "abcdefghij".repeat(50);
  await page.route(/\/api\/sessions\/[^/]+\/blocks\//, (route) =>
    route.fulfill({
      json: { id: b.id, type: b.type, title: "t", contentType: "json", content: JSON.stringify({ short: "a", long }, null, 2), redacted: false, findings: [], revealed: false, chars: 600 },
    }),
  );
  await kcv.open(page, sid);
  await open(page, kcv.url, sid, b.id);
  const lines = page.locator("[data-testid=inspector] .json-line");
  await expect(lines.first()).toBeVisible();
  const m = await page.evaluate((long) => {
    const els = [...document.querySelectorAll<HTMLElement>("[data-testid=inspector] .json-line")];
    const longEl = els.find((e) => e.textContent?.includes(long))!;
    const shortEl = els.find((e) => e.textContent?.includes('"short"'))!;
    const probe = document.createElement("span");
    probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
    probe.textContent = "0".repeat(120);
    longEl.parentElement!.appendChild(probe);
    const w120 = probe.getBoundingClientRect().width;
    probe.remove();
    return { w: longEl.getBoundingClientRect().width, w120, h: longEl.getBoundingClientRect().height, h1: shortEl.getBoundingClientRect().height };
  }, long);
  expect(m.w).toBeLessThanOrEqual(m.w120 + 2);
  expect(m.h).toBeGreaterThan(m.h1 * 1.5);
});
