// Writes fixtures/store/ (a synthetic kiro home) from the readable definitions in fixtures/defs/.
// Run: npm run fixtures. The output is deterministic, so a second run changes no byte.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { FixtureDef, Line } from "../fixtures/defs/lib.js";
import { f01 } from "../fixtures/defs/f01-single-turn.js";
import { f02 } from "../fixtures/defs/f02-tools.js";
import { f03 } from "../fixtures/defs/f03-subagent.js";
import { f04 } from "../fixtures/defs/f04-compaction.js";
import { f05 } from "../fixtures/defs/f05-revert.js";
import { f06 } from "../fixtures/defs/f06-first-turn.js";
import { f07 } from "../fixtures/defs/f07-drift.js";
import { f08 } from "../fixtures/defs/f08-switch.js";
import { f09 } from "../fixtures/defs/f09-secrets.js";

export const FIXTURES: FixtureDef[] = [f01, f02, f03, f04, f05, f06, f07, f08, f09];

/** A pid above the Linux maximum (2^22), so it never names a live process. */
export const DEAD_PID = 2147483646;

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const store = join(root, "fixtures", "store");

function write(path: string, body: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body);
}

function serialize(lines: Line[], trailing?: string): string {
  const out = lines.map((l) => ("raw" in l ? l.raw : JSON.stringify(l)) + "\n").join("");
  return trailing ? out + trailing : out;
}

function main(): void {
  rmSync(store, { recursive: true, force: true });
  const index: Record<string, unknown[]> = {};
  const listing: Record<string, unknown> = {};
  for (const f of FIXTURES) {
    const dir = join(store, "sessions", f.workspaceHash, f.sessionId);
    write(join(dir, "session.json"), JSON.stringify(f.sessionJson, null, 2) + "\n");
    write(join(dir, "messages.jsonl"), serialize(f.lines, f.trailingFragment));
    for (const [id, lines] of Object.entries(f.children ?? {})) {
      write(join(dir, "sub-executions", `${id}.jsonl`), serialize(lines));
    }
    for (const [name, body] of Object.entries(f.toolOutputs ?? {})) {
      write(join(dir, "tool-outputs", name), body);
    }
    write(join(dir, "facts.json"), JSON.stringify({ branch: "main", head: "0000000", cwd: "/work/demo" }) + "\n");
    write(
      join(store, "session-leases", `${f.sessionId}.lease`),
      JSON.stringify({
        v: 1,
        pid: DEAD_PID,
        parentPid: DEAD_PID - 1,
        instanceId: `inst-${f.workspaceHash}`,
        hostId: "host-invented",
        acquiredAt: f.sessionJson.createdAt,
        token: "lease-token-invented",
        clientName: "kiro-cli",
      }) + "\n",
    );
    if (f.name === "f06-first-turn") write(join(dir, ".lock"), JSON.stringify({ pid: DEAD_PID }) + "\n");
    (index[f.workspaceHash] ??= []).push({ id: f.sessionId, title: f.sessionJson.title, agentMode: f.sessionJson.agentMode });
    listing[f.name] = {
      sessionId: f.sessionId,
      path: `sessions/${f.workspaceHash}/${f.sessionId}`,
      children: Object.keys(f.children ?? {}),
      toolOutputs: Object.keys(f.toolOutputs ?? {}),
      notes: f.notes,
    };
  }
  for (const [hash, entries] of Object.entries(index)) {
    write(join(store, "sessions", hash, ".index", "index.json"), JSON.stringify({ sessions: entries }, null, 2) + "\n");
    write(
      join(store, "session-index", `${hash}.jsonl`),
      entries.map((e) => JSON.stringify({ at: "2026-11-01T00:00:00.000Z", op: "add", sessionPath: `sessions/${hash}/${(e as { id: string }).id}` }) + "\n").join(""),
    );
  }
  // A session folder that holds only session.json: discovery skips it (no trace).
  const headerOnly = join(store, "sessions", "0a00000000000000", "sess_00000000-0000-4000-8000-0000000000ff");
  write(join(headerOnly, "session.json"), JSON.stringify({ id: "sess_00000000-0000-4000-8000-0000000000ff", title: "Header only", agentMode: "demo-helper" }, null, 2) + "\n");
  // The legacy store: discovery skips it (decision D-03).
  write(join(store, "sessions", "cli", "00000000-0000-4000-8000-0000000000ee.jsonl"), JSON.stringify({ version: 1, kind: "Prompt", data: { text: "legacy" } }) + "\n");
  write(join(store, "sessions", "cli", "00000000-0000-4000-8000-0000000000ee.json"), JSON.stringify({ conversation_id: "legacy" }) + "\n");

  write(join(root, "fixtures", "fixtures.json"), JSON.stringify({ storeRoot: "fixtures/store", deadPid: DEAD_PID, fixtures: listing }, null, 2) + "\n");
  write(join(root, "fixtures", "secrets.json"), JSON.stringify({ fixture: f09.name, secrets: f09.secrets }, null, 2) + "\n");
  console.log(`wrote ${FIXTURES.length} fixture sessions to ${store}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
