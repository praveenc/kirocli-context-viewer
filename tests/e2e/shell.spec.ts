import { test, expect } from "./harness.js";

test("AC-19 the live view shows a new block after an append with no reload", async ({ page, kcv }) => {
  const w = kcv.writer("f02-tools");
  for (let i = 0; i < 6; i++) await w.next();
  await kcv.open(page, w.sessionId);
  const blocks = async () => Number(/^\d+/.exec((await page.getByTestId("block-count").textContent())!)![0]);
  const before = await blocks();
  let navigations = 0;
  page.on("framenavigated", () => navigations++);
  const line = await w.next(); // the next line of f02 makes one more block
  expect(line).toBeTruthy();
  await w.next();
  await expect.poll(blocks, { timeout: 3000 }).toBeGreaterThan(before);
  expect(navigations).toBe(0);
});
