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
  /** Open one tab of the details drawer. */
  details(page: Page, tab: "startup" | "activity" | "blocks" | "turns" | "about"): Promise<void>;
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
        await expect(page.getByTestId("finding")).toBeVisible();
      },
      async details(page, tab) {
        if (!(await page.getByTestId("details").isVisible())) await page.getByTestId("open-details").click();
        await page.locator(`#tab-${tab}`).click();
        await expect(page.locator(`#tab-${tab}`)).toHaveAttribute("aria-selected", "true");
      },
    };
    await use(k);
    await app.close();
    removeHome(home);
  },
});

export { expect };
