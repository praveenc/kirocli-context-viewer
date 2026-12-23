import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Delta } from "../../src/core/types.js";
import { SseClient, start, type Started } from "../helpers/http.js";
import { LiveWriter, REPO, removeHome, sleep, tempHome } from "../helpers/live-writer.js";

// AC-18: an appended line reaches a stream client in 200 ms or less at p95, over 200 appends,
// with the production watch settings (fs.watch plus the 250 ms poll).

const N = 200;
const THRESHOLD_MS = 200;

let home = "";
let s: Started;

beforeAll(async () => {
  home = tempHome();
  s = await start(home, { pollMs: 250 });
});
afterAll(async () => {
  await s.app.close();
  removeHome(home);
});

function pct(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]!;
}

describe("stream latency bench", () => {
  it("AC-18 an appended line reaches a stream client in 200 ms or less at p95", async () => {
    const w = new LiveWriter(home, "f01-single-turn");
    for (let i = 0; i < 4; i++) await w.next();
    const c = new SseClient(s.port, `/api/sessions/${w.sessionId}/stream`);
    await c.first((e) => e.event === "snapshot");
    const sent = new Map<string, number>();
    const got = new Map<string, number>();
    c.next(() => false, 600_000).catch(() => undefined);
    const onDelta = (d: Delta, at: number) => {
      for (const b of d.added) if (sent.has(b.id) && !got.has(b.id)) got.set(b.id, at);
    };
    const seen = new Set<unknown>();
    const poll = setInterval(() => {
      for (const e of c.events) {
        if (e.event !== "delta" || seen.has(e)) continue;
        seen.add(e);
        onDelta(e.data as Delta, e.at);
      }
    }, 1);
    const { statSync } = await import("node:fs");
    let offset = statSync(w.file).size;
    for (let i = 0; i < N; i++) {
      const line =
        JSON.stringify({
          id: `bench-${i}`,
          timestamp: new Date(Date.now()).toISOString(),
          payload: { type: "assistant", operationType: "Say", content: `Bench reply number ${i}.`, reasoningModelId: "qdev::claude-opus-5.5", responseMessageId: `r${i}` },
        }) + "\n";
      sent.set(`m:${offset}`, performance.now());
      appendFileSync(w.file, line);
      offset += Buffer.byteLength(line);
      await sleep(25);
    }
    const deadline = Date.now() + 3000;
    while (got.size < N && Date.now() < deadline) await sleep(10);
    clearInterval(poll);
    c.close();
    const lat = [...sent].filter(([id]) => got.has(id)).map(([id, t0]) => got.get(id)! - t0).sort((a, b) => a - b);
    const result = {
      criterion: "AC-18",
      measure: "file append to stream delta received, ms",
      samples: N,
      received: lat.length,
      p50: Math.round(pct(lat, 50) * 10) / 10,
      p95: Math.round(pct(lat, 95) * 10) / 10,
      max: Math.round(lat.at(-1)! * 10) / 10,
      thresholdMs: THRESHOLD_MS,
      pass: lat.length === N && pct(lat, 95) <= THRESHOLD_MS,
      node: process.version,
      date: new Date().toISOString(),
    };
    mkdirSync(join(REPO, "evidence", "bench"), { recursive: true });
    writeFileSync(join(REPO, "evidence", "bench", "AC-18-stream-latency.json"), JSON.stringify(result, null, 2) + "\n");
    expect(lat.length).toBe(N);
    expect(result.p95).toBeLessThanOrEqual(THRESHOLD_MS);
  }, 60_000);
});
