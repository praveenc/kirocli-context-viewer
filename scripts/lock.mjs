// Pins the fixtures and golden files with sha256 so the implementer cannot edit the judge.
// Usage: node scripts/lock.mjs --write | --check
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOCK = "fixtures/LOCK.sha256";
const DIRS = ["fixtures/store", "fixtures/golden", "fixtures/defs"];
const FILES = ["fixtures/fixtures.json", "fixtures/secrets.json"];

function walk(dir, out) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
}

/** Map of relative path (posix) to sha256 hex for every locked file present on disk. */
export function computeLock(root = ROOT) {
  const abs = [];
  for (const d of DIRS) walk(join(root, d), abs);
  for (const f of FILES) if (existsSync(join(root, f))) abs.push(join(root, f));
  const entries = abs.map((p) => [relative(root, p).split(sep).join("/"), createHash("sha256").update(readFileSync(p)).digest("hex")]);
  return new Map(entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
}

export function writeLock(root = ROOT) {
  const map = computeLock(root);
  writeFileSync(join(root, LOCK), [...map].map(([p, h]) => `${h}  ${p}`).join("\n") + "\n");
  return map.size;
}

/** Returns { ok, problems[] }. A missing lock file is a problem. */
export function checkLock(root = ROOT) {
  const lockPath = join(root, LOCK);
  if (!existsSync(lockPath)) return { ok: false, problems: [`${LOCK} is missing (run: node scripts/lock.mjs --write)`] };
  const locked = new Map();
  for (const line of readFileSync(lockPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (m) locked.set(m[2], m[1]);
    else return { ok: false, problems: [`${LOCK}: malformed line: ${line}`] };
  }
  const actual = computeLock(root);
  const problems = [];
  for (const [p, h] of locked) {
    if (!actual.has(p)) problems.push(`missing: ${p}`);
    else if (actual.get(p) !== h) problems.push(`mismatch: ${p}`);
  }
  for (const p of actual.keys()) if (!locked.has(p)) problems.push(`extra: ${p}`);
  return { ok: problems.length === 0, problems };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2];
  if (mode === "--write") {
    console.log(`wrote ${LOCK} (${writeLock()} files)`);
  } else if (mode === "--check") {
    const r = checkLock();
    if (!r.ok) {
      console.error(r.problems.join("\n"));
      process.exit(1);
    }
    console.log("fixture lock ok");
  } else {
    console.error("usage: node scripts/lock.mjs --write | --check");
    process.exit(2);
  }
}
