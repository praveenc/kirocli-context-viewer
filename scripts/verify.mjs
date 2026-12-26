// The single gate: static checks, lock check, tests, then a per-criterion summary under evidence/.
// Usage:
//   node scripts/verify.mjs [--through M0..M5]           every step, then the summary (local use)
//   node scripts/verify.mjs --part static|unit|e2e|timing [--shard i/n]
//                                                        one part only; writes evidence/steps-<part>.json
//   node scripts/verify.mjs --collect [--through M0..M5] no tests; the summary from the part reports (CI gate)
//     --docs-only: the browser tests were skipped, so a criterion that only they check is "not run"
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkLock } from "./lock.mjs";
import { planShards } from "./shards.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const EV = join(ROOT, "evidence");
const bin = (n) => join(ROOT, "node_modules", ".bin", n);
const criteria = JSON.parse(readFileSync(join(ROOT, "scripts", "criteria.json"), "utf8"));

// --- arguments ---
const USAGE = "usage: node scripts/verify.mjs [--through M0..M5] | --part static|unit|e2e|timing [--shard i/n] | --collect [--docs-only] [--through M0..M5]";
const PARTS = ["static", "unit", "e2e", "timing"];
const args = process.argv.slice(2);
const opt = (n) => {
  const i = args.indexOf(n);
  return i >= 0 ? (args[i + 1] ?? "") : null;
};
function usage() {
  console.error(USAGE);
  process.exit(2);
}
let through = "all";
if (opt("--through") !== null) {
  through = opt("--through").toUpperCase();
  if (!/^M[0-5]$/.test(through)) usage();
}
const part = opt("--part");
const shard = opt("--shard");
const collect = args.includes("--collect");
const docsOnly = args.includes("--docs-only");
if (docsOnly && !collect) usage();
if (part !== null && !PARTS.includes(part)) usage();
if (part !== null && collect) usage();
if (shard !== null) {
  const m = /^(\d+)\/(\d+)$/.exec(shard);
  if (part !== "e2e" || !m || Number(m[1]) < 1 || Number(m[1]) > Number(m[2])) usage();
}
const maxMs = through === "all" ? 5 : Number(through.slice(1));
const required = (c) => Number(c.milestone.slice(1)) <= maxMs;

mkdirSync(join(EV, "bench"), { recursive: true });

// --- steps ---
const steps = [];
// Tests write into evidence/ only when this is set (tests/helpers/evidence.ts).
process.env.KCV_EVIDENCE = "1";

function run(name, cmd, cmdArgs, env = {}) {
  const t0 = Date.now();
  console.log(`> ${name}`);
  const r = spawnSync(cmd, cmdArgs, { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...env } });
  const ok = r.status === 0;
  steps.push({ name, ok, ms: Date.now() - t0, note: ok ? "" : r.error ? String(r.error.message) : `exit ${r.status}` });
  return ok;
}
function hasSpecs(dir) {
  if (!existsSync(dir)) return false;
  return readdirSync(dir).some((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? hasSpecs(p) : /\.spec\.ts$/.test(e);
  });
}
function lockStep() {
  const t0 = Date.now();
  const r = checkLock(ROOT);
  if (!r.ok) console.error(r.problems.join("\n"));
  steps.push({ name: "fixture lock", ok: r.ok, ms: Date.now() - t0, note: r.ok ? "" : r.problems.slice(0, 3).join("; ") });
}
function vitestStep() {
  run("vitest", bin("vitest"), [
    "run", "--passWithNoTests",
    "--reporter=default", "--reporter=json", "--reporter=junit",
    "--outputFile.json=evidence/vitest.json", "--outputFile.junit=evidence/junit.xml",
  ]);
}
const e2e = hasSpecs(join(ROOT, "tests", "e2e"));
function printSteps() {
  console.log("\nSteps");
  for (const s of steps) console.log(`  ${s.ok ? "pass" : "FAIL"}  ${s.name.padEnd(14)} ${(s.ms / 1000).toFixed(1)} s${s.note ? `  ${s.note}` : ""}`);
}

// --- one part (a CI job): run it, write evidence/steps-<part>.json, no summary ---
if (part !== null) {
  const tag = part === "e2e" && shard ? `e2e-${shard.split("/")[0]}` : part;
  const pwOut = (f) => {
    rmSync(join(EV, f), { force: true });
    return { PLAYWRIGHT_JSON_OUTPUT_NAME: `evidence/${f}` };
  };
  const buildIfMissing = () => existsSync(join(ROOT, "dist", "web")) || run("build", "npm", ["run", "build"]);
  if (part === "static") {
    run("tsc", bin("tsc"), ["-p", "tsconfig.json", "--noEmit"]);
    run("eslint", bin("eslint"), ["."]);
    lockStep();
  } else if (part === "unit") {
    for (const f of ["vitest.json", "junit.xml"]) rmSync(join(EV, f), { force: true });
    vitestStep();
  } else if (e2e && buildIfMissing()) {
    if (part === "e2e") {
      // A shard runs whole spec files, split by their CI time (scripts/shards.mjs), not Playwright's --shard.
      let files = [];
      if (shard) {
        const [i, n] = shard.split("/").map(Number);
        const mine = planShards(ROOT, n)[i - 1];
        files = mine.files.map((f) => `tests/e2e/${f}`);
        console.log(`Shard ${shard}: ${mine.files.join(" ")} (planned ${mine.seconds.toFixed(1)} s)`);
      }
      run(`playwright e2e${shard ? ` ${shard}` : ""}`, bin("playwright"), ["test", "--project=e2e", "--reporter=json", ...files], pwOut(`playwright-${tag}.json`));
    } else {
      // The @timing tests and the benches, one at a time, with nothing else on the machine.
      run("playwright timing", bin("playwright"), ["test", "--project=timing", "--project=bench", "--no-deps", "--workers=1", "--reporter=json"], pwOut("playwright-timing.json"));
    }
  }
  writeFileSync(join(EV, `steps-${tag}.json`), JSON.stringify({ part, shard, steps }, null, 2) + "\n");
  printSteps();
  const partOk = steps.every((s) => s.ok);
  console.log(`Part: ${part}${shard ? ` ${shard}` : ""}   Result: ${partOk ? "PASS" : "FAIL"}   Steps: evidence/steps-${tag}.json`);
  process.exit(partOk ? 0 : 1);
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(join(EV, file), "utf8"));
  } catch {
    return null;
  }
}
const evFiles = readdirSync(EV).sort();
let pwFiles;
if (collect) {
  // The CI gate: the steps come from the part reports, in part order, then shard order.
  const rank = (f) => {
    const m = /^steps-([a-z0-9]+)(?:-(\d+))?\.json$/.exec(f);
    return [PARTS.indexOf(m[1]), Number(m[2] ?? 0)];
  };
  const stepFiles = evFiles.filter((f) => /^steps-[a-z0-9]+(-\d+)?\.json$/.test(f) && PARTS.includes(/^steps-([a-z0-9]+)/.exec(f)[1]));
  stepFiles.sort((a, b) => {
    const [pa, sa] = rank(a);
    const [pb, sb] = rank(b);
    return pa - pb || sa - sb;
  });
  for (const f of stepFiles) {
    const r = readJson(f);
    if (!Array.isArray(r?.steps)) steps.push({ name: f, ok: false, ms: 0, note: "unreadable step report" });
    else steps.push(...r.steps);
  }
  console.log(`Collected ${stepFiles.length} step reports: ${stepFiles.join(", ") || "none"}`);
  pwFiles = evFiles.filter((f) => /^playwright.*\.json$/.test(f));
} else {
  run("tsc", bin("tsc"), ["-p", "tsconfig.json", "--noEmit"]);
  run("eslint", bin("eslint"), ["."]);
  lockStep();
  vitestStep();
  if (e2e) {
    if (run("build", "npm", ["run", "build"])) {
      run("playwright", bin("playwright"), ["test", "--reporter=json"], { PLAYWRIGHT_JSON_OUTPUT_NAME: "evidence/playwright.json" });
    }
  }
  pwFiles = e2e ? ["playwright.json"] : [];
}

// --- collect tests ---
// Each test: { name, status: passed|failed|skipped, source: "vitest.json"|"playwright*.json" }
const tests = [];
const vt = readJson("vitest.json");
for (const f of vt?.testResults ?? []) {
  for (const a of f.assertionResults ?? []) {
    const name = [...(a.ancestorTitles ?? []), a.title].join(" ");
    const status = a.status === "passed" ? "passed" : a.status === "failed" ? "failed" : "skipped";
    tests.push({ name, status, source: "vitest.json" });
  }
}
function walkPw(suite, path, source) {
  const here = suite.title && !/\.spec\.ts$/.test(suite.title) ? [...path, suite.title] : path;
  for (const s of suite.specs ?? []) {
    const skipped = (s.tests ?? []).every((t) => t.status === "skipped");
    const status = skipped ? "skipped" : s.ok ? "passed" : "failed";
    tests.push({ name: [...here, s.title].join(" "), status, source });
  }
  for (const c of suite.suites ?? []) walkPw(c, here, source);
}
for (const f of pwFiles) for (const s of readJson(f)?.suites ?? []) walkPw(s, [], f);

// --- map to criteria ---
const stepOk = (n) => steps.find((s) => s.name === n)?.ok === true;
// Without the benches, evidence/bench holds only the committed files of an older run.
const benchFiles = !docsOnly && existsSync(join(EV, "bench")) ? readdirSync(join(EV, "bench")) : [];
const rows = criteria.map((c) => {
  const mine = tests.filter((t) => (t.name.match(/AC-\d{2}/g) ?? []).includes(c.id));
  const passed = mine.filter((t) => t.status === "passed").length;
  const failed = mine.filter((t) => t.status === "failed").length;
  let result;
  if (mine.length === 0) result = docsOnly ? "not run" : "not implemented";
  else if (failed > 0) result = "failed";
  else if (passed === 0) result = "skipped";
  else result = "passed";
  if (c.id === "AC-30" && result === "passed" && !(stepOk("tsc") && stepOk("eslint"))) result = "failed";
  const evidence = [...new Set(mine.map((t) => t.source))];
  for (const b of benchFiles) if (b.startsWith(c.id) && b.endsWith(".json")) evidence.push(`bench/${b}`);
  return { ...c, required: required(c), result, passed, total: mine.length, evidence };
});

const failedTests = tests.filter((t) => t.status === "failed");
const noId = tests.filter((t) => !/AC-\d{2}/.test(t.name)).length;
const badRequired = rows.filter((r) => r.required && r.result !== "passed" && r.result !== "not run");
// "not run" is accepted only when the static checks and the unit tests did run.
const ranRest = !docsOnly || (["tsc", "eslint", "fixture lock", "vitest"].every(stepOk) && tests.length > 0);
const ok = ranRest && steps.every((s) => s.ok) && failedTests.length === 0 && badRequired.length === 0;

// --- evidence ---
function gitCommit() {
  try {
    const head = readFileSync(join(ROOT, ".git", "HEAD"), "utf8").trim();
    if (!head.startsWith("ref: ")) return head;
    const ref = head.slice(5);
    const refFile = join(ROOT, ".git", ref);
    if (existsSync(refFile)) return readFileSync(refFile, "utf8").trim();
    const packed = readFileSync(join(ROOT, ".git", "packed-refs"), "utf8").split("\n").find((l) => l.endsWith(` ${ref}`));
    return packed ? packed.split(" ")[0] : "unknown";
  } catch {
    return "unknown";
  }
}
const summary = {
  title: "kirocli-context-viewer verification summary",
  date: new Date().toISOString(),
  commit: gitCommit(),
  node: process.version,
  scope: through,
  ...(collect ? { mode: "collect" } : {}),
  ...(docsOnly ? { docsOnly } : {}),
  ok,
  steps,
  criteria: rows,
  counts: { testsTotal: tests.length, testsFailed: failedTests.length, testsWithoutCriterionId: noId },
};
writeFileSync(join(EV, "summary.json"), JSON.stringify(summary, null, 2) + "\n");

const esc = (s) => String(s).replace(/\|/g, "\\|");
const md = [
  `# ${summary.title}`,
  "",
  `- Date: ${summary.date}`,
  `- Commit: ${summary.commit}`,
  `- Node: ${summary.node}`,
  `- Scope: ${through === "all" ? "all (30 criteria required)" : `through ${through}`}`,
  ...(collect ? ["- Mode: collected from the CI jobs (`--collect`)"] : []),
  ...(docsOnly ? ["- Documentation-only change: the browser tests and the benches did not run"] : []),
  `- Overall: ${ok ? "PASS" : "FAIL"}`,
  "",
  "## Steps",
  "",
  "| Step | Result | Duration | Note |",
  "|---|---|---|---|",
  ...steps.map((s) => `| ${s.name} | ${s.ok ? "pass" : "fail"} | ${(s.ms / 1000).toFixed(1)} s | ${esc(s.note)} |`),
  "",
  "## Criteria",
  "",
  "| Id | Criterion | Check | Milestone | Result | Tests | Evidence |",
  "|---|---|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.id} | ${esc(r.text)} | ${r.check} | ${r.milestone}${r.required ? "" : " (out of scope)"} | ${r.result} | ${r.passed}/${r.total} | ${r.evidence.map((e) => `[${e}](${e})`).join(", ")} |`),
  "",
  "## Counts",
  "",
  `- Tests total: ${tests.length}`,
  `- Tests failed: ${failedTests.length}`,
  `- Tests without a criterion id: ${noId}`,
  "",
];
writeFileSync(join(EV, "summary.md"), md.join("\n"));

// --- stdout ---
printSteps();
console.log("\nCriteria");
for (const r of rows) console.log(`  ${r.id}  ${r.milestone}  ${r.result.padEnd(15)} ${r.passed}/${r.total}${r.required ? "" : "  (out of scope)"}`);
console.log(`\nTests: ${tests.length} total, ${failedTests.length} failed, ${noId} without a criterion id`);
if (docsOnly) console.log(`Documentation-only change: ${rows.filter((r) => r.result === "not run").length} criteria not run (browser tests and benches skipped)`);
console.log(`Scope: ${through}   Result: ${ok ? "PASS" : "FAIL"}   Summary: evidence/summary.md`);
process.exit(ok ? 0 : 1);
