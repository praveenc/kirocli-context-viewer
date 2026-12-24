import { mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Preview } from "../../src/core/types.js";
import { view } from "../../src/core/ledger/ledger.js";
import { loadSessionDir, loadSessionDirAsync } from "../../src/core/ledger/load.js";
import { BUILTIN } from "../../src/core/manifest/index.js";
import { nodeFs, type FsPort } from "../../src/core/store/fsport.js";
import { get, SseClient, start, type Started } from "../helpers/http.js";
import { listing, removeHome, tempHome } from "../helpers/live-writer.js";

let home = "";
let s: Started | undefined;
let c: SseClient | undefined;

const id = (f: string) => listing().fixtures[f]!.sessionId;
const isMessages = (p: string) => p.endsWith("messages.jsonl");

/** An FsPort that counts every read of a messages file, by path. */
function countingFs(): { fs: FsPort; reads: string[] } {
  const reads: string[] = [];
  const fs: FsPort = {
    ...nodeFs,
    readFile(p) {
      if (isMessages(p)) reads.push(p);
      return nodeFs.readFile(p);
    },
    readRange(p, offset, length) {
      if (isMessages(p)) reads.push(p);
      return nodeFs.readRange(p, offset, length);
    },
    readChunks(p, chunkBytes) {
      if (isMessages(p)) reads.push(p);
      return nodeFs.readChunks(p, chunkBytes);
    },
  };
  return { fs, reads };
}

async function preview(port: number, sessionId: string): Promise<Preview | null> {
  const r = await get(port, `/api/sessions/${sessionId}/preview`);
  expect(r.status).toBe(200);
  return (JSON.parse(r.body) as { preview: Preview | null }).preview;
}

beforeEach(() => {
  home = tempHome();
});
afterEach(async () => {
  c?.close();
  await s?.app.close();
  s = undefined;
  c = undefined;
  removeHome(home);
});

describe("startup preview cache (#45)", () => {
  it("AC-27 the chunked read builds the same view as the whole-file read", async () => {
    for (const f of Object.keys(listing().fixtures)) {
      const dir = join(home, listing().fixtures[f]!.path);
      const want = JSON.stringify(view(loadSessionDir(dir, { manifest: BUILTIN })));
      for (const chunkBytes of [97, 4096, 1024 * 1024]) {
        expect([f, chunkBytes, JSON.stringify(view(await loadSessionDirAsync(dir, { manifest: BUILTIN, chunkBytes })))]).toEqual([f, chunkBytes, want]);
      }
    }
  });
  it("AC-27 a second preview request for unchanged files reads no session file", async () => {
    const { fs, reads } = countingFs();
    s = await start(home, { fs });
    const target = id("f06-first-turn");
    const first = await preview(s.port, target);
    expect(first).not.toBeNull();
    expect(reads.length).toBeGreaterThan(0);
    const source = reads.find((p) => p.includes(first!.sourceSessionId))!;
    expect(source, "the source session was read").toBeTruthy();

    reads.length = 0;
    expect(await preview(s.port, target)).toEqual(first);
    expect(reads, "a cached preview reads no messages file").toEqual([]);

    // A newer mtime on the source invalidates the entry.
    const later = new Date(Date.now() + 60_000);
    utimesSync(source, later, later);
    expect(await preview(s.port, target)).toEqual(first);
    expect(reads).toContain(source);

    reads.length = 0;
    expect(await preview(s.port, target)).toEqual(first);
    expect(reads).toEqual([]);
  });

  it("AC-27 two preview requests at the same time share one read", async () => {
    const { fs, reads } = countingFs();
    s = await start(home, { fs });
    const target = id("f06-first-turn");
    const [a, b] = await Promise.all([preview(s.port, target), preview(s.port, target)]);
    expect(a).not.toBeNull();
    expect(b).toEqual(a);
    expect(new Set(reads).size).toBe(reads.length);
  });

  it(
    "AC-27 heartbeats keep their interval while a large preview is read",
    async () => {
      // A 40 MB earlier session with the agent and workspace of f06, newer than f05, so it is the
      // first candidate. Its lines are f01's (demo-helper, /work/demo) repeated.
      const target = id("f06-first-turn");
      const sourceId = "sess_0b000000-0000-4000-8000-00000000004b";
      const dir = join(home, "sessions", "0b0000000000004b", sourceId);
      const f01 = join(home, listing().fixtures["f01-single-turn"]!.path);
      mkdirSync(dir, { recursive: true });
      const header = JSON.parse(readFileSync(join(f01, "session.json"), "utf8")) as Record<string, unknown>;
      writeFileSync(join(dir, "session.json"), JSON.stringify({ ...header, id: sourceId, title: "Large earlier session", createdAt: "2026-11-07T09:00:00.000Z" }));
      const once = readFileSync(join(f01, "messages.jsonl"));
      const copies = Math.ceil((40 * 1024 * 1024) / once.length);
      writeFileSync(join(dir, "messages.jsonl"), Buffer.concat(Array.from({ length: copies }, () => once)));

      s = await start(home);
      c = new SseClient(s.port, `/api/sessions/${id("f02-tools")}/stream`);
      await c.first((e) => e.event === "snapshot", 10_000);
      await c.next((e) => e.event === "heartbeat");
      const t0 = performance.now();
      const p = await preview(s.port, target);
      const t1 = performance.now();
      expect(p?.sourceSessionId).toBe(sourceId);
      const beats = c.events.filter((e) => e.event === "heartbeat" && e.at >= t0 && e.at <= t1).map((e) => e.at);
      const marks = [t0, ...beats, t1];
      const gaps = marks.slice(1).map((m, i) => m - marks[i]!);
      expect(Math.max(...gaps), `gaps ${gaps.map((g) => Math.round(g)).join(",")} over ${Math.round(t1 - t0)} ms`).toBeLessThanOrEqual(1500);
    },
    120_000,
  );
});
