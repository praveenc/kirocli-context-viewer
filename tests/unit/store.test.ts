import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { findSession, listSessions, listToolOutputs } from "../../src/core/store/discovery.js";
import { RECENT_MS, liveState, pidAlive, readLeasePid } from "../../src/core/store/liveness.js";
import { nodeFs } from "../../src/core/store/fsport.js";
import { listing, makeLive, removeHome, tempHome } from "../helpers/live-writer.js";

const homes: string[] = [];
const home = (): string => {
  const h = tempHome();
  homes.push(h);
  return h;
};
afterEach(() => {
  for (const h of homes.splice(0)) removeHome(h);
});

describe("store discovery", () => {
  it("AC-01 discovery lists every fixture session and marks the live one", () => {
    const h = home();
    makeLive(h, "f06-first-turn");
    const fx = listing().fixtures;
    const list = listSessions(h);
    expect(list.map((e) => e.id).sort()).toEqual(Object.values(fx).map((f) => f.sessionId).sort());
    expect(list).toHaveLength(9);
    // header-only folder and the legacy cli folder are skipped
    expect(list.some((e) => e.dir.includes("0a00000000000000"))).toBe(false);
    expect(list.some((e) => e.dir.includes("/cli"))).toBe(false);
    expect(list[0]!.id).toBe(fx["f06-first-turn"]!.sessionId);
    expect(list[0]!.live).toBe("live");
    expect(list.filter((e) => e.live === "live")).toHaveLength(1);

    const f03 = list.find((e) => e.id === fx["f03-subagent"]!.sessionId)!;
    expect(f03.subExecutions).toEqual([...fx["f03-subagent"]!.children].sort());
    const f02 = list.find((e) => e.id === fx["f02-tools"]!.sessionId)!;
    expect(listToolOutputs(f02.dir)).toEqual(fx["f02-tools"]!.toolOutputs);

    for (const e of list) {
      expect(e.meta.id).toBe(e.id);
      expect(e.meta.title).not.toBe("");
      expect(e.meta.model).not.toBe("");
      expect(e.size).toBeGreaterThan(0);
      expect(e.messagesPath.endsWith("messages.jsonl")).toBe(true);
    }
  });

  it("AC-01 discovery skips names that fail the id-shape filters", () => {
    const h = home();
    const fx = listing().fixtures["f01-single-turn"]!;
    const mk = (...parts: string[]): void => {
      const d = join(h, "sessions", ...parts);
      mkdirSync(d, { recursive: true });
      writeFileSync(join(d, "messages.jsonl"), "{}\n");
      writeFileSync(join(d, "session.json"), "{}");
    };
    mk("0a01000000000001", "sess_..", "etc");
    mk("0a01000000000001", "sess_not-a-uuid");
    mk("0a01000000000001", "sess_../../etc");
    mk("0B0F000000000001", "sess_01000000-0000-4000-8000-0000000000aa"); // uppercase workspace, no lowercase twin (macOS ignores case)
    mk("zz01000000000001", "sess_01000000-0000-4000-8000-0000000000bb");
    mk("0a0100000000000", "sess_01000000-0000-4000-8000-0000000000cc"); // 15 chars
    mk("..", "x"); // lands next to sessions, never listed
    const list = listSessions(h);
    expect(list).toHaveLength(9);
    expect(list.every((e) => /^sess_[0-9a-f-]{36}$/i.test(e.id))).toBe(true);
    expect(findSession(h, "sess_../../etc")).toBeNull();
    expect(findSession(h, "../../etc")).toBeNull();
    expect(findSession(h, fx.sessionId)?.id).toBe(fx.sessionId);
  });

  it("AC-01 a session folder without messages.jsonl and a bad sub-execution name are skipped", () => {
    const h = home();
    const fx = listing().fixtures["f03-subagent"]!;
    const sd = join(h, fx.path);
    writeFileSync(join(sd, "sub-executions", "bad name.jsonl"), "");
    writeFileSync(join(sd, "sub-executions", "notes.txt"), "");
    mkdirSync(join(sd, "tool-outputs"), { recursive: true });
    writeFileSync(join(sd, "tool-outputs", "bad name"), "");
    writeFileSync(join(sd, "tool-outputs", "ok-1.txt"), "");
    mkdirSync(join(h, "sessions", "0a03000000000003", "sess_03000000-0000-4000-8000-0000000000dd"), { recursive: true });
    const list = listSessions(h);
    expect(list).toHaveLength(9);
    const e = list.find((x) => x.id === fx.sessionId)!;
    expect(e.subExecutions).toEqual([...fx.children].sort());
    expect(listToolOutputs(e.dir)).toEqual(["ok-1.txt"]);
  });

  it("AC-01 fs port never throws on missing paths", () => {
    expect(nodeFs.readdir("/nonexistent-kcv")).toEqual([]);
    expect(nodeFs.stat("/nonexistent-kcv")).toBeNull();
    expect(nodeFs.readFile("/nonexistent-kcv")).toBeNull();
    expect(nodeFs.readRange("/nonexistent-kcv", 0, 10)).toBeNull();
    expect(listSessions("/nonexistent-kcv")).toEqual([]);
  });
});

describe("store liveness", () => {
  const now = 1_000_000_000_000;

  it("AC-02 a lease that names a dead pid does not mark a session live", () => {
    const h = home();
    const list = listSessions(h);
    // fixture leases hold the dead pid, and every temp copy has a fresh mtime
    expect(list.some((e) => e.live === "live")).toBe(false);
    expect(list.every((e) => e.live === "recent")).toBe(true);
    expect(readLeasePid(h, listing().fixtures["f01-single-turn"]!.sessionId, nodeFs)).toBe(listing().deadPid);
    expect(pidAlive(listing().deadPid)).toBe(false);
  });

  it("AC-02 a recent mtime with a dead pid gives recent", () => {
    expect(liveState({ leasePid: 2147483646, mtimeMs: now - 1000, now, alive: () => false })).toBe("recent");
    expect(liveState({ mtimeMs: now - 1000, now })).toBe("recent");
  });

  it("AC-02 a live pid with a recent mtime gives live, from a lease or a lock", () => {
    expect(liveState({ leasePid: 5, mtimeMs: now - 1000, now, alive: (p) => p === 5 })).toBe("live");
    expect(liveState({ leasePid: 9, lockPid: 5, mtimeMs: now - 1000, now, alive: (p) => p === 5 })).toBe("live");
  });

  it("AC-02 a live pid with an mtime older than 10 minutes gives idle", () => {
    expect(liveState({ leasePid: 5, mtimeMs: now - RECENT_MS - 1, now, alive: () => true })).toBe("idle");
    expect(liveState({ leasePid: 5, mtimeMs: now - RECENT_MS, now, alive: () => true })).toBe("live");
    expect(liveState({ mtimeMs: now - RECENT_MS - 1, now })).toBe("idle");
  });

  it("AC-02 pidAlive handles invalid pids and EPERM", () => {
    expect(pidAlive(process.pid)).toBe(true);
    expect(pidAlive(1)).toBe(true); // EPERM counts as alive
    expect(pidAlive(0)).toBe(false);
    expect(pidAlive(-5)).toBe(false);
    expect(pidAlive(1.5)).toBe(false);
    expect(pidAlive(Number.NaN)).toBe(false);
  });

  it("AC-02 listing uses a lock pid and the injected alive check", () => {
    const h = home();
    const fx = listing().fixtures["f06-first-turn"]!;
    const e0 = listSessions(h).find((e) => e.id === fx.sessionId)!;
    const lockPid = JSON.parse(nodeFs.readFile(join(e0.dir, ".lock"))!.toString()) as { pid: number };
    expect(lockPid.pid).toBe(listing().deadPid);
    const t = e0.mtimeMs + 1000;
    const live = listSessions(h, { now: t, alive: (p) => p === lockPid.pid }).find((e) => e.id === fx.sessionId)!;
    expect(live.live).toBe("live");
    const idle = listSessions(h, { now: e0.mtimeMs + RECENT_MS + 1, alive: () => true }).find((e) => e.id === fx.sessionId)!;
    expect(idle.live).toBe("idle");
  });
});
