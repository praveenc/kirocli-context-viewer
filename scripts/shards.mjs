// Splits the e2e spec files into shards of about equal CI time (used by verify.mjs --shard i/n).
// Playwright's own --shard puts neighbouring tests together, so one slow file filled one shard.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** The spec files of tests/e2e that the e2e project runs: every *.spec.ts except bench.spec.ts. */
export function listSpecFiles(root) {
  return readdirSync(join(root, "tests", "e2e"))
    .filter((f) => f.endsWith(".spec.ts") && f !== "bench.spec.ts")
    .sort();
}

/** { "<spec file name>": seconds } from tests/e2e/durations.json. */
export function readDurations(root) {
  return JSON.parse(readFileSync(join(root, "tests", "e2e", "durations.json"), "utf8"));
}

/**
 * Longest-processing-time rule: files by weight descending, then by name; each goes to the shard
 * with the least total so far, ties to the lowest index. A file with no weight gets the mean weight.
 * Returns n shards: { files, seconds }.
 */
export function assignShards(files, durations, n) {
  const known = files.filter((f) => typeof durations[f] === "number");
  const mean = known.length ? known.reduce((s, f) => s + durations[f], 0) / known.length : 1;
  const weight = (f) => (typeof durations[f] === "number" ? durations[f] : mean);
  const shards = Array.from({ length: n }, () => ({ files: [], seconds: 0 }));
  const order = [...files].sort((a, b) => weight(b) - weight(a) || (a < b ? -1 : a > b ? 1 : 0));
  for (const f of order) {
    let best = shards[0];
    for (const s of shards) if (s.seconds < best.seconds) best = s;
    best.files.push(f);
    best.seconds += weight(f);
  }
  return shards;
}

/** The plan for the files on disk. */
export function planShards(root, n) {
  return assignShards(listSpecFiles(root), readDurations(root), n);
}
