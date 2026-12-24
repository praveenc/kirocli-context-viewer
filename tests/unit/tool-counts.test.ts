import { describe, expect, it } from "vitest";
import { view } from "../../src/core/ledger/ledger.js";
import { loadSessionDir } from "../../src/core/ledger/load.js";
import { BUILTIN } from "../../src/core/manifest/index.js";
import { fixtureDir, listing } from "../helpers/live-writer.js";

const empty = () => ({ total: 0, ok: 0, failed: 0, denied: 0, cancelled: 0, missing: 0, pending: 0 });

describe("tool counts per turn", () => {
  for (const name of Object.keys(listing().fixtures)) {
    it(`AC-12 tool counts per turn equal a count by turn over all calls (${name})`, () => {
      const st = loadSessionDir(fixtureDir(name), { manifest: BUILTIN });
      const want = new Map<number, ReturnType<typeof empty>>();
      for (const c of st.main.calls.values()) {
        const n = want.get(c.turn) ?? empty();
        n.total += 1;
        n[c.status] += 1;
        want.set(c.turn, n);
      }
      for (const t of view(st).turns) expect([t.index, t.tools]).toEqual([t.index, want.get(t.index) ?? empty()]);
    });
  }
});
