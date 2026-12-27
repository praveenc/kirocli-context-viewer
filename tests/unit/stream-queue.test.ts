import { afterEach, expect, it, vi } from "vitest";
import { loadSessionDir } from "../../src/core/ledger/load.js";
import { view } from "../../src/core/ledger/ledger.js";
import { BUILTIN } from "../../src/core/manifest/index.js";
import type { SessionHeader } from "../../src/core/types.js";
import { diff, metaOf, remember, snapshotOf } from "../../src/server/delta.js";
import { follow } from "../../src/web/lib/api.js";
import { fixtureDir } from "../helpers/live-writer.js";
import { clearQueue, enqueue, getState } from "../../src/web/lib/store.js";

afterEach(() => vi.unstubAllGlobals());

it("AC-18 a queued event of a closed stream does not reach the next session", () => {
  let frame: () => void = () => undefined;
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => ((frame = fn), 1));
  const before = getState();
  enqueue({ kind: "progress", data: { loadedBytes: 1, totalBytes: 2 } });
  clearQueue();
  frame();
  expect(getState()).toBe(before);
  enqueue({ kind: "progress", data: { loadedBytes: 1, totalBytes: 2 } });
  frame();
  expect(getState().progress).toEqual({ loadedBytes: 1, totalBytes: 2 });
});

it("AC-18 a delta with new session fields changes the header and keeps the live figures", () => {
  let frame: () => void = () => undefined;
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => ((frame = fn), 1));
  const v = view(loadSessionDir(fixtureDir("f01-single-turn"), { manifest: BUILTIN }));
  const header: SessionHeader = { id: "s", title: "Old", agent: "a", model: "m", effort: "low", workspace: "/w", live: "live", lastActivity: "", contextPct: 1, credits: null, subExecutions: [] };
  enqueue({ kind: "snapshot", data: snapshotOf(header, v, "1", 1) });
  const sent = remember(v, metaOf(header));
  expect(diff(sent, v, metaOf(header), 2)).toBeNull();
  const d = diff(sent, v, metaOf({ ...header, title: "New", effort: "high" }), 2)!;
  enqueue({ kind: "delta", data: d });
  frame();
  const h = getState().data!.header;
  expect(h).toMatchObject({ id: "s", title: "New", effort: "high", model: "m", live: "live" });
  expect(h.contextPct).toBe(v.window.usagePercentage);
});

it("AC-01 a refused stream marks the session missing, and a lost connection does not", () => {
  class FakeSource extends EventTarget {
    static readonly CLOSED = 2;
    readyState = 0;
    static last: FakeSource;
    constructor() { super(); FakeSource.last = this; }
    close(): void { this.readyState = 2; }
  }
  vi.stubGlobal("EventSource", FakeSource);
  vi.stubGlobal("window", { setInterval: () => 1, clearInterval: () => undefined });
  follow("sess_ffffffff-0000-4000-8000-000000000000");
  const last = FakeSource.last;
  last.dispatchEvent(new Event("error"));
  expect(getState().stream).toBe("connecting");
  last.readyState = 2;
  last.dispatchEvent(new Event("error"));
  expect(getState().stream).toBe("missing");
});
