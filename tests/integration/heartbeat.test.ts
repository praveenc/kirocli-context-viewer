import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nodeFs, type FsPort } from "../../src/core/store/fsport.js";
import { SseClient, start, type Started } from "../helpers/http.js";
import { LiveWriter, listing, removeHome, sleep, tempHome } from "../helpers/live-writer.js";

let home = "";
let s: Started | undefined;
let c: SseClient | undefined;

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

describe("heartbeat", () => {
  it(
    "AC-01 the heartbeat refreshes the live state of its session without a listing of the store",
    async () => {
      const root = join(home, "sessions");
      const counts = { root: 0 };
      const fs: FsPort = {
        ...nodeFs,
        readdir(p) {
          if (p === root) counts.root += 1;
          return nodeFs.readdir(p);
        },
      };
      const w = new LiveWriter(home, "f02-tools");
      for (let i = 0; i < 3; i++) await w.next();
      s = await start(home, { fs });
      c = new SseClient(s.port, `/api/sessions/${w.sessionId}/stream`);
      await c.first((e) => e.event === "snapshot");
      const beats = () => c!.events.filter((e) => e.event === "heartbeat");
      const first = await c.next((e) => e.event === "heartbeat");
      expect((first.data as { live: string }).live).toBe("live");
      const before = counts.root;
      const n0 = beats().length;

      // The lease now names a dead pid. The next refresh (every 10th heartbeat) must show it.
      writeFileSync(join(home, "session-leases", `${w.sessionId}.lease`), JSON.stringify({ v: 1, pid: listing().deadPid }));
      const deadline = Date.now() + 9000;
      while (beats().length < n0 + 12 && Date.now() < deadline) await sleep(100);

      expect(beats().length).toBeGreaterThanOrEqual(n0 + 12);
      expect(counts.root).toBe(before);
      expect((beats().at(-1)!.data as { live: string }).live).toBe("recent");
    },
    15_000,
  );
});
