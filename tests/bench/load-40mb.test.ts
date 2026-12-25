import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadSessionDir, loadSessionDirAsync } from "../../src/core/ledger/load.js";
import { BUILTIN } from "../../src/core/manifest/index.js";
import { writeEvidence } from "../helpers/evidence.js";
import { writeRepeatedSession } from "../helpers/large-session.js";
import { FIXTURE_STORE } from "../helpers/live-writer.js";

// AC-25 (#65): a 40 MB session with no compaction loads in 4 s or less. The session is f01's main
// file repeated: one breakdown per copy and no tombstone, so the window keeps every block. Before
// the fix the work per breakdown grew with the blocks in the window and this load took about 9 s.

const RUNS = 3;
const THRESHOLD_MS = 4000;

let root = "";
let dir = "";
let bytes = 0;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "kcv-bench-"));
  dir = join(root, "sess_0c000000-0000-4000-8000-000000000065");
  bytes = writeRepeatedSession(FIXTURE_STORE, "f01-single-turn", dir);
});
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

describe("large session load bench", () => {
  it(
    "AC-25 a 40 MB session with no compaction loads in 4 s or less (#65)",
    async () => {
      const runs: number[] = [];
      for (let i = 0; i < RUNS; i++) {
        const t0 = performance.now();
        loadSessionDir(dir, { manifest: BUILTIN });
        runs.push(Math.round(performance.now() - t0));
      }
      // The chunked reader of the startup preview runs the same reducer; time it too.
      const t0 = performance.now();
      await loadSessionDirAsync(dir, { manifest: BUILTIN });
      const asyncMs = Math.round(performance.now() - t0);
      const loadMs = median(runs);
      const result = {
        criterion: "AC-25",
        measure: "loadSessionDir on a 40 MB session with no compaction, median ms",
        bytes,
        loadMs,
        runs,
        asyncMs,
        thresholdMs: THRESHOLD_MS,
        pass: loadMs <= THRESHOLD_MS,
        node: process.version,
        date: new Date().toISOString(),
      };
      writeEvidence("bench/AC-25-40mb-no-compaction.json", JSON.stringify(result, null, 2) + "\n");
      expect(loadMs).toBeLessThanOrEqual(THRESHOLD_MS);
    },
    // Three loads at the threshold, the async load and slack for a slow CI host.
    90_000,
  );
});
