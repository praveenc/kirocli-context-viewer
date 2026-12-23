import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Block, Snapshot } from "../../src/core/types.js";
import { get, SseClient } from "../helpers/http.js";
import { REPO, listing, removeHome, sleep, tempHome } from "../helpers/live-writer.js";

// AC-17: a run over a fixture store changes no byte and no mtime in it, and the tool writes no
// file that holds fixture content. The server runs as its own process with HOME, TMPDIR,
// XDG_CONFIG_HOME and the working directory pointed at empty folders that are checked afterwards.

interface Stamp {
  sha: string;
  size: number;
  mtimeMs: number;
}

function walk(dir: string, out = new Map<string, Stamp>(), root = dir): Map<string, Stamp> {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out, root);
    else out.set(relative(root, p), { sha: createHash("sha256").update(readFileSync(p)).digest("hex"), size: st.size, mtimeMs: st.mtimeMs });
  }
  return out;
}

let kiro = "";
let sandbox = "";
let child: ChildProcess;
let port = 0;
let out = "";
let before: Map<string, Stamp>;
let build = "";

beforeAll(async () => {
  kiro = tempHome("kcv-audit-store-");
  sandbox = mkdtempSync(join(tmpdir(), "kcv-audit-env-"));
  for (const d of ["home", "tmp", "cwd", "config"]) {
    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(sandbox, d));
  }
  // Run the production build (plain node, no loader), compiled into a folder outside the sandbox.
  build = mkdtempSync(join(tmpdir(), "kcv-audit-build-"));
  const tsc = spawnSync(process.execPath, [join(REPO, "node_modules", "typescript", "bin", "tsc"), "-p", join(REPO, "tsconfig.build.json"), "--outDir", build], { encoding: "utf8" });
  if (tsc.status !== 0) throw new Error(tsc.stdout + tsc.stderr);
  writeFileSync(join(build, "package.json"), JSON.stringify({ type: "module" }));
  before = walk(kiro);
  child = spawn(process.execPath, [join(build, "cli", "kcv.js"), "serve", "--port", "0", "--kiro-home", kiro], {
    cwd: join(sandbox, "cwd"),
    env: { ...process.env, HOME: join(sandbox, "home"), TMPDIR: join(sandbox, "tmp"), XDG_CONFIG_HOME: join(sandbox, "config"), NODE_OPTIONS: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout!.on("data", (c: Buffer) => (out += c.toString()));
  child.stderr!.on("data", (c: Buffer) => (out += c.toString()));
  const deadline = Date.now() + 15_000;
  while (!/listening on 127\.0\.0\.1:(\d+)/.test(out) && Date.now() < deadline) await sleep(50);
  port = Number(/listening on 127\.0\.0\.1:(\d+)/.exec(out)?.[1]);
}, 30_000);

afterAll(() => {
  child?.kill("SIGKILL");
  removeHome(kiro);
  rmSync(sandbox, { recursive: true, force: true });
  if (build) rmSync(build, { recursive: true, force: true });
});

describe("read-only audit", () => {
  it("AC-17 serving every fixture session changes no byte and no mtime and writes no file", async () => {
    expect(port).toBeGreaterThan(0);
    const sessions = JSON.parse((await get(port, "/api/sessions")).body) as { sessions: { id: string; subExecutions: string[] }[] };
    expect(sessions.sessions.length).toBe(9);
    for (const s of sessions.sessions) {
      const c = new SseClient(port, `/api/sessions/${s.id}/stream`);
      const snap = (await c.first((e) => e.event === "snapshot", 10_000)).data as Snapshot;
      for (const b of snap.blocks as Block[]) {
        const base = `/api/sessions/${s.id}/blocks/${encodeURIComponent(b.id)}`;
        await get(port, base);
        await get(port, `${base}?reveal=1`, { "x-kcv-reveal": "1", "sec-fetch-site": "same-origin" });
        if (typeof b.meta.spill === "string") await get(port, `/api/sessions/${s.id}/spill/${encodeURIComponent(b.meta.spill)}`);
      }
      for (const sub of s.subExecutions) {
        const sc = new SseClient(port, `/api/sessions/${s.id}/sub/${sub}/stream`);
        await sc.first((e) => e.event === "snapshot", 10_000);
        sc.close();
      }
      await sleep(600); // at least one heartbeat and one poll
      c.close();
    }
    await get(port, "/api/manifest");
    child.kill("SIGTERM");
    await new Promise((r) => child.once("exit", r));

    const after = walk(kiro);
    expect([...after.keys()].sort()).toEqual([...before.keys()].sort());
    const changed = [...before].filter(([p, s]) => {
      const a = after.get(p)!;
      return a.sha !== s.sha || a.size !== s.size || a.mtimeMs !== s.mtimeMs;
    });
    expect(changed).toEqual([]);
    for (const d of ["home", "tmp", "cwd", "config"]) expect([d, [...walk(join(sandbox, d)).keys()]]).toEqual([d, []]);
  }, 120_000);

  it("AC-17 the process output holds no fixture content", () => {
    const samples: string[] = [];
    for (const name of Object.keys(listing().fixtures)) {
      const meta = JSON.parse(readFileSync(join(kiro, listing().fixtures[name]!.path, "session.json"), "utf8")) as { title: string };
      samples.push(meta.title);
    }
    const secrets = JSON.parse(readFileSync(join(REPO, "fixtures", "secrets.json"), "utf8")) as { secrets: { value: string }[] };
    for (const s of secrets.secrets) samples.push(s.value);
    expect(samples.filter((s) => out.includes(s))).toEqual([]);
    expect(out).toMatch(/listening on 127\.0\.0\.1:/);
  });
});
