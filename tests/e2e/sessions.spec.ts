// The session list on the home page and as a dialog over an open session (FR-1).
import { test, expect } from "./harness.js";

test("AC-01 ui the home page lists the sessions, filters them and opens one", async ({ page, kcv }) => {
  await page.goto(kcv.url);
  const list = page.getByTestId("picker");
  await expect(list).toBeVisible();
  await expect(page.getByTestId("open-picker")).toHaveCount(0);
  const rows = list.locator("tbody tr");
  const total = await rows.count();
  expect(total).toBeGreaterThan(3);
  await expect(page.getByTestId("session-count")).toHaveText(`${total} sessions`);
  // The session launched last is first. In the fixtures that is f09, launched on 10 November.
  await expect(rows.first()).toHaveAttribute("data-session", kcv.id("f09-secrets"));
  await expect(list.locator('th[aria-sort="descending"]')).toHaveText(/Started/);

  // The "/" key focuses the search box. Search words match the title.
  await page.keyboard.press("/");
  await expect(page.getByTestId("session-search")).toBeFocused();
  await page.keyboard.type("compaction");
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId("session-count")).toHaveText(`1 of ${total} sessions`);
  await page.getByTestId("session-clear").click();
  await expect(rows).toHaveCount(total);

  // An agent chip filters the list to that agent.
  await list.locator(`tr[data-session="${kcv.id("f04-compaction")}"] .agent-chip`).click();
  await expect(page.getByTestId("session-agent")).toHaveValue("demo-helper");
  for (const chip of await list.locator(".agent-chip").allTextContents()) expect(chip).toBe("demo-helper");

  // Enter opens the only match.
  await page.getByTestId("session-clear").click();
  await page.getByTestId("session-search").fill("tool outcomes");
  await page.getByTestId("session-search").press("Enter");
  await expect(page).toHaveURL(new RegExp(`#/s/${kcv.id("f02-tools")}$`));
  await expect(page.getByTestId("dashboard")).toBeVisible();
  await expect(list).toHaveCount(0);
});

test("AC-01 ui the list opens over a session and keeps its filters", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  await page.getByTestId("open-picker").click();
  const list = page.getByTestId("picker");
  await expect(list).toHaveAttribute("role", "dialog");
  await expect(list.locator(`tr[data-session="${kcv.id("f02-tools")}"]`)).toHaveClass(/sel/);
  await page.getByTestId("session-search").fill("sub-agents");
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  await page.getByTestId("open-picker").click();
  await expect(page.getByTestId("session-search")).toHaveValue("sub-agents");
  await list.locator("tbody tr").first().click();
  await expect(page).toHaveURL(new RegExp(`#/s/${kcv.id("f03-subagent")}$`));
  await expect(list).toHaveCount(0);
});

test("AC-01 ui a link to a missing session says so and leads back to the list (#92)", async ({ page, kcv }) => {
  await page.goto(`${kcv.url}#/s/sess_ffffffff-0000-4000-8000-000000000000`);
  await expect(page.getByTestId("missing")).toContainText("This session does not exist");
  await expect(page.getByTestId("loading")).toHaveCount(0);
  await expect(page.getByTestId("stream-status")).toHaveAttribute("data-state", "missing");
  await page.getByTestId("missing").getByRole("button").click();
  await expect(page.getByTestId("picker")).toBeVisible();
});

test("AC-26 ui the page behind the session picker is inert, and focus returns on close (#94)", async ({ page, kcv }) => {
  await kcv.open(page, kcv.id("f02-tools"));
  const button = page.getByTestId("open-picker");
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("session-search")).toBeFocused();
  await expect(page.locator(".shell")).toHaveAttribute("inert", "");
  await page.keyboard.press("Escape");
  await expect(page.locator(".shell")).not.toHaveAttribute("inert");
  await expect(button).toBeFocused();
});
