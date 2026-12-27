// Playwright fixtures: a real kcv server on an ephemeral loopback port over a temporary copy of the
// fixture store, serving the built UI from dist/web.
import { test as base, expect, type Page } from "@playwright/test";
import { join } from "node:path";
import { createApp, type App } from "../../src/server/app.js";
import { LiveWriter, REPO, listing, removeHome, tempHome } from "../helpers/live-writer.js";

export interface Kcv {
  home: string;
  url: string;
  app: App;
  id(fixture: string): string;
  writer(fixture: string): LiveWriter;
  open(page: Page, sessionId: string): Promise<void>;
  /** Open a card that is collapsed by default. */
  expand(page: Page, card: "findings" | "breakdown"): Promise<void>;
  /** Show every block in the table, not only the 15 largest. */
  showAll(page: Page): Promise<void>;
}

export const test = base.extend<{ kcv: Kcv }>({
  // Playwright needs an object pattern here even when the fixture uses no other fixture.
  // eslint-disable-next-line no-empty-pattern
  kcv: async ({}, use) => {
    const home = tempHome("kcv-e2e-");
    const app = createApp({ kiroHome: home, webRoot: join(REPO, "dist", "web"), manifestPath: "/nonexistent/kcv-e2e/block-types.json", pollMs: 100 });
    const { url } = await app.listen(0);
    const k: Kcv = {
      home,
      url,
      app,
      id: (f) => listing().fixtures[f]!.sessionId,
      writer: (f) => new LiveWriter(home, f),
      async open(page, sessionId) {
        await page.goto(`${url}#/s/${sessionId}`);
        await expect(page.getByTestId("stream-status")).toHaveAttribute("data-state", /live|idle/);
        await expect(page.getByTestId("dashboard")).toBeVisible();
      },
      async expand(page, card) {
        await page.getByTestId(card).locator("summary").click({ position: { x: 20, y: 20 } });
        await expect(page.getByTestId(card)).toHaveAttribute("open", "");
      },
      async showAll(page) {
        const all = page.getByTestId("show-all");
        if (await all.isVisible()) await all.click();
      },
    };
    await use(k);
    await app.close();
    removeHome(home);
  },
});

export { expect };
