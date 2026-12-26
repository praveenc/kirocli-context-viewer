import { afterEach, expect, it, vi } from "vitest";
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
