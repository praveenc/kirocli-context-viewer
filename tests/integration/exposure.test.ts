import { readdirSync, readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { start } from "../helpers/http.js";
import { REPO, removeHome, tempHome } from "../helpers/live-writer.js";
import { writeEvidence } from "../helpers/evidence.js";

// T5.3: search the project for wide binds and prove that the running server listens on 127.0.0.1 only.

const PATTERN = /0\.0\.0\.0|\[::\]|listen\(|--host/;
const SKIP = new Set(["node_modules", ".git", "dist", "coverage", "tmp", "context", "test-results", "playwright-report", "evidence", "fixtures"]);

/** Every hit and the reason it is safe. A hit with no reason fails the sweep. */
function classify(file: string, line: string): string | null {
  if (file.startsWith("tests/")) return /0\.0\.0\.0|\[::\]|--host/.test(line) ? "a test input that must be refused, or a test assertion" : "test code";
  if (file === "src/server/app.ts" && /server\.listen\(\{ host: BIND_ADDRESS/.test(line)) return "binds BIND_ADDRESS (127.0.0.1)";
  if (file === "src/server/app.ts" && /^\s*listen\(p(ort)?: number\)/.test(line)) return "App.listen, the wrapper that calls server.listen with BIND_ADDRESS";
  if (file === "src/server/serve.ts" && /app\.listen\(o\.port\)/.test(line)) return "calls App.listen, which binds 127.0.0.1";
  if (file === "src/web/lib/api.ts" && /listen\(es/.test(line)) return "an EventSource listener helper in the browser, not a socket";
  if (file === "vite.config.ts" && /host: "127\.0\.0\.1"/.test(line)) return "the Vite dev server binds 127.0.0.1";
  if (file === "README.md" || file.startsWith("docs/")) return "documentation";
  if (file.startsWith("docs/") || file === "README.md") return "documentation";
  return null;
}

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    if (SKIP.has(e)) continue;
    const p = join(dir, e);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|mjs|json|md|yml|yaml|html|css)$/.test(e) && e !== "package-lock.json") out.push(p);
  }
  return out;
}

/** Listening addresses of this process on `port`: /proc on Linux, lsof on macOS (#48). */
function listeners(port: number): string[] {
  if (process.platform === "darwin") {
    const r = spawnSync("lsof", ["-nP", "-a", `-iTCP:${port}`, "-sTCP:LISTEN", "-p", String(process.pid), "-F", "n"], { encoding: "utf8" });
    if (r.error) throw new Error(`lsof is needed for the bind check on macOS: ${r.error.message}`);
    return r.stdout
      .split("\n")
      .filter((l) => l.startsWith("n"))
      .map((l) => l.slice(1, l.lastIndexOf(":")).replace(/^\[(.*)\]$/, "ipv6:$1"));
  }
  if (process.platform !== "linux") throw new Error(`the bind check supports Linux and macOS, not ${process.platform}`);
  const out: string[] = [];
  for (const f of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    let text: string;
    try {
      text = readFileSync(f, "utf8");
    } catch {
      continue;
    }
    for (const l of text.split("\n").slice(1)) {
      const c = l.trim().split(/\s+/);
      if (c.length < 4 || c[3] !== "0A") continue; // 0A = LISTEN
      const [addr, p] = c[1]!.split(":");
      if (parseInt(p!, 16) !== port) continue;
      out.push(addr!.length === 8 ? addr!.match(/../g)!.reverse().map((h) => parseInt(h, 16)).join(".") : `ipv6:${addr}`);
    }
  }
  return out;
}

describe("exposure sweep", () => {
  it("AC-16 every wide-bind pattern in the project is safe and the server listens on 127.0.0.1 only", async () => {
    const hits: { file: string; line: number; text: string; reason: string | null }[] = [];
    for (const f of walk(REPO)) {
      const rel = relative(REPO, f);
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((t, i) => {
          if (PATTERN.test(t)) hits.push({ file: rel, line: i + 1, text: t.trim().slice(0, 140), reason: classify(rel, t) });
        });
    }
    const home = tempHome();
    const s = await start(home);
    const procListeners = listeners(s.port);
    const ss = spawnSync("ss", ["-ltnH", `sport = :${s.port}`], { encoding: "utf8" });
    await s.app.close();
    removeHome(home);
    const bad = hits.filter((h) => !h.reason);
    const md = [
      "# Exposure sweep",
      "",
      `Date: ${new Date().toISOString()}. Pattern: \`${PATTERN.source}\`, over the project except dependencies, build output and fixtures.`,
      "",
      "| File | Line | Text | Why it is safe |",
      "|---|---|---|---|",
      ...hits.map((h) => `| ${h.file} | ${h.line} | \`${h.text.replace(/\|/g, "\\|").replace(/`/g, "'")}\` | ${h.reason ?? "**not safe**"} |`),
      "",
      "## Listening sockets of a running server",
      "",
      `From the socket table (/proc/net/tcp and tcp6 on Linux, lsof on macOS) for the server's port: ${procListeners.join(", ") || "none found"}.`,
      "",
      "```",
      ss.status === 0 ? ss.stdout.trim().replace(/users:\(.*\)/, "") : "ss is not available on this host",
      "```",
      "",
      `Result: ${bad.length === 0 && procListeners.length > 0 && procListeners.every((a) => a === "127.0.0.1") ? "pass" : "fail"}.`,
      "",
    ].join("\n");
    writeEvidence("exposure.md", md);
    expect(bad).toEqual([]);
    expect(procListeners.length).toBeGreaterThan(0);
    expect(procListeners.every((a) => a === "127.0.0.1")).toBe(true);
  });
});
