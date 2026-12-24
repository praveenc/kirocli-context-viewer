// The viewer version, read once from package.json. `kcv --version` and /api/manifest share it.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

let cached: string | undefined;

export function viewerVersion(): string {
  if (cached !== undefined) return cached;
  for (const p of ["../../package.json", "../../../package.json"]) {
    try {
      const pkg = JSON.parse(readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8")) as { name?: string; version?: string };
      if (pkg.name === "kirocli-context-viewer") return (cached = pkg.version ?? "0.0.0");
    } catch {
      /* try the next location */
    }
  }
  return (cached = "0.0.0");
}
