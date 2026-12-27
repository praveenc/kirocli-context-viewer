// One folder watcher serves every sub-agent file of a session (#98).
import { appendFileSync, copyFileSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { start, type Started } from "../helpers/http.js";
import { listing, removeHome, sleep, tempHome } from "../helpers/live-writer.js";

const watch = vi.hoisted(() => ({ calls: 0 }));
vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return { ...fs, watch: (...a: Parameters<typeof fs.watch>) => ((watch.calls += 1), fs.watch(...a)) };
});

const RUNS = 30;
let home = "";
let s: Started;
let dir = "";
let first = "";
const f = listing().fixtures["f03-subagent"]!;

beforeEach(async () => {
  home = tempHome();
  dir = join(home, f.path, "sub-executions");
  first = readdirSync(dir).sort()[0]!;
  for (let i = 0; i < RUNS; i++) copyFileSync(join(dir, first), join(dir, first.replace(/^(\w{4})\w{4}/, (_m, a: string) => a + i.toString(16).padStart(4, "0"))));
  s = await start(home);
  watch.calls = 0;
});
afterEach(async () => {
  await s.app.close();
  removeHome(home);
});

async function until(cond: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !cond(); i++) await sleep(20);
  expect(cond()).toBe(true);
}

it("AC-18 the number of watchers does not grow with the number of sub-agent files", async () => {
  const fo = s.app.registry.follow(f.sessionId)!;
  await fo.start();
  await until(() => fo.st.children.size >= RUNS);
  await sleep(200);
  expect(watch.calls).toBeLessThanOrEqual(3);
});

it("AC-18 an append to a sub-agent file reaches the view, and a replaced file rebuilds it", async () => {
  const fo = s.app.registry.follow(f.sessionId)!;
  await fo.start();
  const id = first.slice(0, -6);
  const count = (): number => (fo.currentView().children[id] ?? []).length;
  const before = count();
  expect(before).toBeGreaterThan(0);
  const file = join(dir, first);
  const whole = readFileSync(file, "utf8");
  appendFileSync(file, whole);
  await until(() => count() > before);
  writeFileSync(`${file}.new`, whole);
  renameSync(`${file}.new`, file);
  await until(() => fo.loaded && count() === before);
});
