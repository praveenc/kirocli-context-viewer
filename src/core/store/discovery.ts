// Session discovery under <kiro-home>/sessions/<16-hex>/sess_<uuid>/. Directory names are untrusted.
import { basename, join } from "node:path";
import { decodeSessionJson } from "../adapter/session.js";
import type { SessionMeta } from "../adapter/events.js";
import type { LiveState } from "../types.js";
import { nodeFs, type FsPort } from "./fsport.js";
import { SESSION_ID_RE, SUB_ID_RE } from "./ids.js";
import { liveState, readLeasePid, readLockPid } from "./liveness.js";

export interface SessionEntry {
  id: string;
  dir: string;
  messagesPath: string;
  size: number;
  mtimeMs: number;
  meta: SessionMeta;
  live: LiveState;
  subExecutions: string[];
}

interface DiscoveryOptions {
  fs?: FsPort;
  now?: number;
  alive?: (pid: number) => boolean;
}

const WORKSPACE_RE = /^[0-9a-f]{16}$/;
const TOOL_OUTPUT_RE = /^[\w.-]{1,255}$/;

export function listSubExecutions(dir: string, fs: FsPort = nodeFs): string[] {
  const out: string[] = [];
  for (const name of fs.readdir(join(dir, "sub-executions"))) {
    if (!name.endsWith(".jsonl")) continue;
    const stem = name.slice(0, -".jsonl".length);
    if (!SUB_ID_RE.test(stem)) continue;
    if (fs.stat(join(dir, "sub-executions", name))?.isFile) out.push(stem);
  }
  return out.sort();
}

export function listToolOutputs(dir: string, fs: FsPort = nodeFs): string[] {
  const out: string[] = [];
  for (const name of fs.readdir(join(dir, "tool-outputs"))) {
    if (!TOOL_OUTPUT_RE.test(name)) continue;
    if (fs.stat(join(dir, "tool-outputs", name))?.isFile) out.push(name);
  }
  return out.sort();
}

/** Read session.json of a session folder. A missing or broken file gives empty fields. */
export function readSessionMeta(dir: string, fs: FsPort = nodeFs): SessionMeta {
  const buf = fs.readFile(join(dir, "session.json"));
  let raw: unknown = null;
  if (buf) {
    try {
      raw = JSON.parse(buf.toString("utf8"));
    } catch {
      raw = null;
    }
  }
  return decodeSessionJson(raw, basename(dir));
}

const RANK: Record<LiveState, number> = { live: 0, recent: 1, idle: 2 };

/** Builds the entry of one session directory, or null when it is not a listable session. */
function readEntry(
  home: string,
  dir: string,
  id: string,
  fs: FsPort,
  now: number,
  alive: ((pid: number) => boolean) | undefined,
): SessionEntry | null {
  if (!fs.stat(dir)?.isDirectory) return null;
  const messagesPath = join(dir, "messages.jsonl");
  const st = fs.stat(messagesPath);
  if (!st || !st.isFile) return null; // D-21
  const live = liveState({
    leasePid: readLeasePid(home, id, fs),
    lockPid: readLockPid(dir, fs),
    mtimeMs: st.mtimeMs,
    now,
    ...(alive ? { alive } : {}),
  });
  return {
    id,
    dir,
    messagesPath,
    size: st.size,
    mtimeMs: st.mtimeMs,
    meta: readSessionMeta(dir, fs),
    live,
    subExecutions: listSubExecutions(dir, fs),
  };
}

/** Rebuilds the entry of a session whose directory is already known, without listing the store. */
export function refreshSession(home: string, known: SessionEntry, opts: DiscoveryOptions = {}): SessionEntry | null {
  return readEntry(home, known.dir, known.id, opts.fs ?? nodeFs, opts.now ?? Date.now(), opts.alive);
}

export function listSessions(home: string, opts: DiscoveryOptions = {}): SessionEntry[] {
  const fs = opts.fs ?? nodeFs;
  const now = opts.now ?? Date.now();
  const root = join(home, "sessions");
  const entries: SessionEntry[] = [];
  for (const ws of fs.readdir(root)) {
    if (!WORKSPACE_RE.test(ws)) continue; // also skips "cli" (D-03)
    const wsDir = join(root, ws);
    if (!fs.stat(wsDir)?.isDirectory) continue;
    for (const id of fs.readdir(wsDir)) {
      if (!SESSION_ID_RE.test(id)) continue;
      const entry = readEntry(home, join(wsDir, id), id, fs, now, opts.alive);
      if (entry) entries.push(entry);
    }
  }
  return entries.sort((a, b) => RANK[a.live] - RANK[b.live] || b.mtimeMs - a.mtimeMs || a.id.localeCompare(b.id));
}

/** Returns the entry only when `id` appears in the listing. No path is built from `id`. */
export function findSession(home: string, id: string, opts: DiscoveryOptions = {}): SessionEntry | null {
  return listSessions(home, opts).find((e) => e.id === id) ?? null;
}
