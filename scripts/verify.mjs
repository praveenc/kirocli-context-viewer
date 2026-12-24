// The single gate: static checks, lock check, tests, then a per-criterion summary under evidence/.
// Usage: node scripts/verify.mjs [--through M0..M5]
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkLock } from "./lock.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const EV = join(ROOT, "evidence");
const bin = (n) => join(ROOT, "node_modules", ".bin", n);
const criteria = JSON.parse(readFileSync(join(ROOT, "scripts", "criteria.json"), "utf8"));

// --- arguments ---
const args = process.argv.slice(2);
let through = "all";
const ti = args.indexOf("--through");
if (ti >= 0) {
  through = (args[ti + 1] ?? "").toUpperCase();
  if (!/^M[0-5]$/.test(through)) {
    console.error("usage: node scripts/verify.mjs [--through M0..M5]");
    process.exit(2);
  }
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

run("tsc", bin("tsc"), ["-p", "tsconfig.json", "--noEmit"]);
run("eslint", bin("eslint"), ["."]);

{
  const t0 = Date.now();
  const r = checkLock(ROOT);
  if (!r.ok) console.error(r.problems.join("\n"));
  steps.push({ name: "fixture lock", ok: r.ok, ms: Date.now() - t0, note: r.ok ? "" : r.problems.slice(0, 3).join("; ") });
}

run("vitest", bin("vitest"), [
  "run", "--passWithNoTests",
  "--reporter=default", "--reporter=json", "--reporter=junit",
  "--outputFile.json=evidence/vitest.json", "--outputFile.junit=evidence/junit.xml",
]);

const e2e = hasSpecs(join(ROOT, "tests", "e2e"));
if (e2e) {
  if (run("build", "npm", ["run", "build"])) {
    run("playwright", bin("playwright"), ["test", "--reporter=json"], { PLAYWRIGHT_JSON_OUTPUT_NAME: "evidence/playwright.json" });
  }
}

// --- collect tests ---
// Each test: { name, status: passed|failed|skipped, source: "vitest.json"|"playwright.json" }
const tests = [];
function readJson(file) {
  try {
    return JSON.parse(readFileSync(join(EV, file), "utf8"));
  } catch {
    return null;
  }
}
const vt = readJson("vitest.json");
for (const f of vt?.testResults ?? []) {
  for (const a of f.assertionResults ?? []) {
    const name = [...(a.ancestorTitles ?? []), a.title].join(" ");
    const status = a.status === "passed" ? "passed" : a.status === "failed" ? "failed" : "skipped";
    tests.push({ name, status, source: "vitest.json" });
  }
}
function walkPw(suite, path) {
  const here = suite.title && !/\.spec\.ts$/.test(suite.title) ? [...path, suite.title] : path;
  for (const s of suite.specs ?? []) {
    const skipped = (s.tests ?? []).every((t) => t.status === "skipped");
    const status = skipped ? "skipped" : s.ok ? "passed" : "failed";
    tests.push({ name: [...here, s.title].join(" "), status, source: "playwright.json" });
  }
  for (const c of suite.suites ?? []) walkPw(c, here);
}
if (e2e) for (const s of readJson("playwright.json")?.suites ?? []) walkPw(s, []);

// --- map to criteria ---
const stepOk = (n) => steps.find((s) => s.name === n)?.ok === true;
const benchFiles = existsSync(join(EV, "bench")) ? readdirSync(join(EV, "bench")) : [];
const rows = criteria.map((c) => {
  const mine = tests.filter((t) => (t.name.match(/AC-\d{2}/g) ?? []).includes(c.id));
  const passed = mine.filter((t) => t.status === "passed").length;
  const failed = mine.filter((t) => t.status === "failed").length;
  let result;
  if (mine.length === 0) result = "not implemented";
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
const badRequired = rows.filter((r) => r.required && r.result !== "passed");
const ok = steps.every((s) => s.ok) && failedTests.length === 0 && badRequired.length === 0;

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
console.log("\nSteps");
for (const s of steps) console.log(`  ${s.ok ? "pass" : "FAIL"}  ${s.name.padEnd(14)} ${(s.ms / 1000).toFixed(1)} s${s.note ? `  ${s.note}` : ""}`);
console.log("\nCriteria");
for (const r of rows) console.log(`  ${r.id}  ${r.milestone}  ${r.result.padEnd(15)} ${r.passed}/${r.total}${r.required ? "" : "  (out of scope)"}`);
console.log(`\nTests: ${tests.length} total, ${failedTests.length} failed, ${noId} without a criterion id`);
console.log(`Scope: ${through}   Result: ${ok ? "PASS" : "FAIL"}   Summary: evidence/summary.md`);
process.exit(ok ? 0 : 1);
