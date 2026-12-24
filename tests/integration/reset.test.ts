import { readFileSync, renameSync, truncateSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BUILTIN } from "../../src/core/manifest/index.js";
import { loadSessionDir } from "../../src/core/ledger/load.js";
import { view, type LedgerView } from "../../src/core/ledger/ledger.js";
import { start, type Started } from "../helpers/http.js";
import { listing, removeHome, sleep, tempHome } from "../helpers/live-writer.js";

// Review finding 1: a reset must rebuild the ledger once. The live ledger after a truncation or
// replacement must equal a fresh load of the same file: turns, activity, usage and line counts.

let home = "";
let s: Started;
beforeEach(async () => {
  home = tempHome();
  s = await start(home);
});
afterEach(async () => {
  await s.app.close();
  removeHome(home);
});

function summary(v: LedgerView) {
  return {
    blocks: v.blocks.length,
    turns: v.turns.length,
    activity: v.activity.length,
    usage: v.usage.length,
    markers: v.markers.length,
    lines: v.diagnostics.lines,
    eventTypes: v.diagnostics.eventTypes,
    credits: v.turns.map((t) => t.credits),
  };
}

async function settled(id: string, dir: string): Promise<void> {
  const want = JSON.stringify(summary(view(loadSessionDir(dir, { manifest: BUILTIN }))));
  for (let i = 0; i < 40; i++) {
    const f = s.app.registry.get(id)!;
    if (f.loaded && JSON.stringify(summary(view(f.st))) === want) break;
    await sleep(50);
  }
  await sleep(400); // two more polls: a duplicate application would land here
}

describe("tailer reset in the live follower", () => {
  const fx = () => listing().fixtures["f02-tools"]!;
  const dir = () => join(home, fx().path);
  const file = () => join(dir(), "messages.jsonl");

  it("AC-04 a replaced trace rebuilds the live ledger once, with no duplicated turn, activity or line", async () => {
    const f = s.app.registry.follow(fx().sessionId)!;
    await f.start();
    const orig = readFileSync(file());
    writeFileSync(file() + ".new", orig);
    renameSync(file() + ".new", file());
    await settled(fx().sessionId, dir());
    expect(summary(view(s.app.registry.get(fx().sessionId)!.st))).toEqual(summary(view(loadSessionDir(dir(), { manifest: BUILTIN }))));
  });

  it("AC-04 a truncated trace rebuilds the live ledger once, with no duplicated turn, activity or line", async () => {
    const f = s.app.registry.follow(fx().sessionId)!;
    await f.start();
    const lines = readFileSync(file(), "utf8").split(/(?<=\n)/);
    truncateSync(file(), 0);
    appendFileSync(file(), lines.slice(0, 22).join(""));
    await settled(fx().sessionId, dir());
    expect(summary(view(s.app.registry.get(fx().sessionId)!.st))).toEqual(summary(view(loadSessionDir(dir(), { manifest: BUILTIN }))));
  });
});
