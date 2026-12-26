import { appendFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FramedLine } from "../../src/core/tail/framer.js";
import { DirWatcher, Tailer } from "../../src/core/tail/tailer.js";

let dir: string;
const stoppers: Array<() => void> = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kcv-tail-"));
});
afterEach(() => {
  while (stoppers.length) stoppers.pop()!();
  rmSync(dir, { recursive: true, force: true });
});

function track<T extends { stop(): void }>(w: T): T {
  stoppers.push(() => w.stop());
  return w;
}

function collect(t: Tailer) {
  const events: Array<{ kind: "lines"; text: string[] } | { kind: "reset"; reason: string }> = [];
  t.on("lines", (ls: FramedLine[]) => events.push({ kind: "lines", text: ls.map((l) => l.bytes.toString("utf8")) }));
  t.on("reset", (r: { reason: string }) => events.push({ kind: "reset", reason: r.reason }));
  return events;
}

const waitFor = async (cond: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
};

describe("Tailer", () => {
  it("AC-04 a truncated file resets the tailer without a crash or a duplicate", () => {
    const file = join(dir, "m.jsonl");
    writeFileSync(file, "aaaa\nbbbb\ncccc\n");
    const t = new Tailer(file);
    const ev = collect(t);
    t.readNow();
    expect(ev).toEqual([{ kind: "lines", text: ["aaaa", "bbbb", "cccc"] }]);
    writeFileSync(file, "xx\nyy\n"); // truncate to shorter content
    t.readNow();
    expect(ev.slice(1)).toEqual([
      { kind: "reset", reason: "truncated" },
      { kind: "lines", text: ["xx", "yy"] },
    ]);
    expect(ev.filter((e) => e.kind === "reset")).toHaveLength(1);
    t.readNow();
    expect(ev).toHaveLength(3); // nothing delivered twice
    appendFileSync(file, "zz\n");
    t.readNow();
    expect(ev[3]).toEqual({ kind: "lines", text: ["zz"] });
  });

  it("AC-04 a replaced file (new inode) resets the tailer", () => {
    const file = join(dir, "m.jsonl");
    writeFileSync(file, "one\n");
    const t = new Tailer(file);
    const ev = collect(t);
    t.readNow();
    const other = join(dir, "other");
    writeFileSync(other, "alpha\nbeta\ngamma\n"); // longer, so only the inode differs
    renameSync(other, file);
    t.readNow();
    expect(ev.slice(1)).toEqual([
      { kind: "reset", reason: "replaced" },
      { kind: "lines", text: ["alpha", "beta", "gamma"] },
    ]);
  });

  it("keeps a partial line until its newline arrives and tolerates a missing file", () => {
    const file = join(dir, "late.jsonl");
    const t = new Tailer(file);
    const ev = collect(t);
    t.readNow(); // missing: no error, no event
    expect(ev).toEqual([]);
    writeFileSync(file, "ab");
    t.readNow();
    expect(ev).toEqual([]);
    appendFileSync(file, "c\nd");
    t.readNow();
    expect(ev).toEqual([{ kind: "lines", text: ["abc"] }]);
  });

  it("AC-03 a poll of a file that did not grow reads nothing", () => {
    const file = join(dir, "idle.jsonl");
    writeFileSync(file, "a\nb");
    const t = track(new Tailer(file));
    const ev = collect(t);
    t.readNow();
    const alloc = vi.spyOn(Buffer, "allocUnsafe");
    try {
      t.readNow();
      expect(alloc).not.toHaveBeenCalled();
      appendFileSync(file, "c\n");
      t.readNow();
      expect(alloc).toHaveBeenCalled();
    } finally {
      alloc.mockRestore();
    }
    expect(ev).toEqual([{ kind: "lines", text: ["a"] }, { kind: "lines", text: ["bc"] }]);
  });

  it("AC-03 live append reaches the listener", async () => {
    const file = join(dir, "live.jsonl");
    writeFileSync(file, "first\n");
    const t = track(new Tailer(file, { pollMs: 250 }));
    const got: string[] = [];
    t.on("lines", (ls: FramedLine[]) => got.push(...ls.map((l) => l.bytes.toString())));
    t.start();
    await waitFor(() => got.includes("first"), 1000);
    const t0 = Date.now();
    appendFileSync(file, "second\n");
    await waitFor(() => got.includes("second"), 1000);
    expect(got).toEqual(["first", "second"]);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});

describe("DirWatcher", () => {
  it("emits added once for a new child file that matches the filter", async () => {
    const sub = join(dir, "sub-executions");
    const w = track(new DirWatcher(sub, (n) => n.endsWith(".jsonl"), { pollMs: 100 }));
    const added: string[] = [];
    w.on("added", (n: string) => added.push(n));
    w.start(); // directory does not exist yet: not an error
    mkdirSync(sub);
    writeFileSync(join(sub, "child1.jsonl"), "");
    writeFileSync(join(sub, "ignore.txt"), "");
    await waitFor(() => added.length > 0, 1000);
    await new Promise((r) => setTimeout(r, 300)); // several polls: still once
    appendFileSync(join(sub, "child1.jsonl"), "x\n");
    await new Promise((r) => setTimeout(r, 150));
    expect(added).toEqual(["child1.jsonl"]);
  });
});
