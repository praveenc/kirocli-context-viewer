// Build a ledger from whole files: the first load of a session, replay, tests and kcv doctor.
// Live sessions feed the same functions with lines from the tailer.
import { join } from "node:path";
import type { Event, LinePos, SessionMeta } from "../adapter/events.js";
import { decodeLine } from "../adapter/kiro3.js";
import { decodeSessionJson } from "../adapter/session.js";
import type { CompiledManifest } from "../manifest/index.js";
import { listSubExecutions } from "../store/discovery.js";
import { nodeFs, type FsPort } from "../store/fsport.js";
import { LineFramer, type FramedLine } from "../tail/framer.js";
import type { TokenEstimator } from "../tokens/index.js";
import { createLedger, noteMalformed, reduce, type LedgerState } from "./ledger.js";

/** Decode and apply framed lines of one file. Returns the decoded events, for callers that need them. */
export function applyLines(st: LedgerState, lines: FramedLine[], subExecutionId?: string): Event[] {
  const out: Event[] = [];
  for (const l of lines) {
    if (l.length === 0) continue;
    const pos: LinePos = { line: l.line, offset: l.offset, length: l.length };
    const d = decodeLine(l.bytes, pos, subExecutionId);
    if (!d.ok) {
      noteMalformed(st);
      continue;
    }
    reduce(st, d.event);
    out.push(d.event);
  }
  return out;
}

/** Frame a whole buffer into complete lines. A trailing partial line is not returned. */
export function frameAll(buf: Buffer): FramedLine[] {
  return new LineFramer().push(buf);
}

export interface LoadOptions {
  manifest: CompiledManifest;
  fs?: FsPort;
  estimator?: TokenEstimator;
  /** Apply main-file lines up to and including this 0-based index. */
  throughLine?: number;
}

export function readSessionMeta(dir: string, fs: FsPort = nodeFs): SessionMeta {
  const buf = fs.readFile(join(dir, "session.json"));
  let raw: unknown = {};
  if (buf) {
    try {
      raw = JSON.parse(buf.toString("utf8"));
    } catch {
      raw = {};
    }
  }
  return decodeSessionJson(raw, dir.split(/[\\/]/).pop() ?? "");
}

/** Load a session folder: every child file, then the main trace. */
export function loadSessionDir(dir: string, o: LoadOptions): LedgerState {
  const fs = o.fs ?? nodeFs;
  const ledgerOpts: Parameters<typeof createLedger>[0] = {
    manifest: o.manifest,
    session: readSessionMeta(dir, fs),
  };
  if (o.estimator) ledgerOpts.estimator = o.estimator;
  const st = createLedger(ledgerOpts);
  for (const id of listSubExecutions(dir, fs)) {
    const buf = fs.readFile(join(dir, "sub-executions", `${id}.jsonl`));
    if (buf) applyLines(st, frameAll(buf), id);
  }
  const main = fs.readFile(join(dir, "messages.jsonl"));
  if (main) {
    let lines = frameAll(main);
    if (o.throughLine !== undefined) lines = lines.filter((l) => l.line <= o.throughLine!);
    applyLines(st, lines);
  }
  return st;
}

/** Longest stretch of line work between two yields. */
const SLICE_MS = 20;

const yieldToLoop = () => new Promise<void>((r) => setImmediate(r));

/**
 * Feed one file to the ledger in chunks. Yields to the event loop after each chunk and whenever
 * the lines of a chunk have taken SLICE_MS, since the cost of a line grows with the ledger.
 */
async function applyFileAsync(st: LedgerState, fs: FsPort, path: string, chunkBytes: number, subExecutionId?: string): Promise<void> {
  const framer = new LineFramer();
  for await (const chunk of fs.readChunks(path, chunkBytes)) {
    let since = performance.now();
    for (const l of framer.push(chunk)) {
      applyLines(st, [l], subExecutionId);
      if (performance.now() - since >= SLICE_MS) {
        await yieldToLoop();
        since = performance.now();
      }
    }
    await yieldToLoop();
  }
}

/**
 * The same ledger as `loadSessionDir` (without `throughLine`), read with asynchronous chunked
 * reads so a large session does not block the event loop.
 */
export async function loadSessionDirAsync(dir: string, o: Omit<LoadOptions, "throughLine"> & { chunkBytes?: number }): Promise<LedgerState> {
  const fs = o.fs ?? nodeFs;
  const chunkBytes = o.chunkBytes ?? 1024 * 1024;
  const ledgerOpts: Parameters<typeof createLedger>[0] = {
    manifest: o.manifest,
    session: readSessionMeta(dir, fs),
  };
  if (o.estimator) ledgerOpts.estimator = o.estimator;
  const st = createLedger(ledgerOpts);
  for (const id of listSubExecutions(dir, fs)) await applyFileAsync(st, fs, join(dir, "sub-executions", `${id}.jsonl`), chunkBytes, id);
  await applyFileAsync(st, fs, join(dir, "messages.jsonl"), chunkBytes);
  return st;
}
