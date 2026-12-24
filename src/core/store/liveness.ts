// Liveness: a session is live when a lease or lock pid is alive and messages.jsonl changed recently.
import { join } from "node:path";
import type { LiveState } from "../types.js";
import type { FsPort } from "./fsport.js";
import { SESSION_ID_RE } from "./ids.js";

/** A session counts as active when messages.jsonl changed within this window. */
export const RECENT_MS = 10 * 60 * 1000;

export function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

function pidFromJson(buf: Buffer | null): number | null {
  if (!buf) return null;
  try {
    const o: unknown = JSON.parse(buf.toString("utf8"));
    if (typeof o === "object" && o !== null && !Array.isArray(o)) {
      const pid = (o as Record<string, unknown>).pid;
      if (typeof pid === "number" && Number.isInteger(pid)) return pid;
    }
  } catch {
    // not JSON
  }
  return null;
}

/** `sessionId` must already be a validated session directory name. */
export function readLeasePid(home: string, sessionId: string, fs: FsPort): number | null {
  if (!SESSION_ID_RE.test(sessionId)) return null;
  return pidFromJson(fs.readFile(join(home, "session-leases", `${sessionId}.lease`)));
}

export function readLockPid(sessionDir: string, fs: FsPort): number | null {
  return pidFromJson(fs.readFile(join(sessionDir, ".lock")));
}

interface LiveStateOptions {
  leasePid?: number | null;
  lockPid?: number | null;
  mtimeMs: number;
  now: number;
  alive?: (pid: number) => boolean;
}

export function liveState(opts: LiveStateOptions): LiveState {
  const alive = opts.alive ?? pidAlive;
  const fresh = opts.now - opts.mtimeMs <= RECENT_MS;
  if (!fresh) return "idle";
  const pids = [opts.leasePid, opts.lockPid];
  const anyAlive = pids.some((p) => typeof p === "number" && alive(p));
  return anyAlive ? "live" : "recent";
}
