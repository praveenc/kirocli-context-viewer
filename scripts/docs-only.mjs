// Says whether a CI run changes documentation only, so that verify.yml can skip the browser tests.
// Usage: node scripts/docs-only.mjs <base commit>   prints only=true or only=false (a GitHub step output)
// Anything it cannot read counts as code, so a doubt runs every test.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** The documentation paths. verify-macos.yml ignores the same ones. */
export const DOC_PATHS = ["docs/**", "*.md", ".github/images/**", ".claude/rules/**"];

/** `dir/**` matches everything under dir; `*.md` matches Markdown files in the root only. */
function isDoc(file) {
  return DOC_PATHS.some((p) => (p.endsWith("/**") ? file.startsWith(p.slice(0, -2)) : !file.includes("/") && file.endsWith(p.slice(1))));
}

/** True when there is at least one changed file and all of them are documentation. */
export function docsOnly(files) {
  return files.length > 0 && files.every(isDoc);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // --no-renames lists both names of a moved file, so code moved into docs/ still counts as code.
  const r = spawnSync("git", ["diff", "--name-only", "--no-renames", "-z", process.argv[2] ?? "", "HEAD", "--"], { encoding: "utf8" });
  if (r.status !== 0) console.error(r.stderr);
  console.log(`only=${r.status === 0 && docsOnly(r.stdout.split("\0").filter(Boolean))}`);
}
