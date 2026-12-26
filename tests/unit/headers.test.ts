import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { HeaderCache } from "../../src/core/ledger/headers.js";
import { loadSessionDir } from "../../src/core/ledger/load.js";
import { view } from "../../src/core/ledger/ledger.js";
import { BUILTIN } from "../../src/core/manifest/index.js";
import { findSession } from "../../src/core/store/discovery.js";
import { nodeFs } from "../../src/core/store/fsport.js";
import { FIXTURE_STORE, listing, removeHome, tempHome } from "../helpers/live-writer.js";

it("AC-10 after a compaction the session list ignores the placeholder 20, as the ledger does", () => {
  const home = tempHome();
  try {
    const f = listing().fixtures["f04-compaction"]!;
    const path = join(home, f.path, "messages.jsonl");
    const lines = readFileSync(path, "utf8").trimEnd().split("\n");
    const at = lines.findIndex((l) => l.includes('"summarization"'));
    expect(at).toBeGreaterThan(0);
    const seen: (number | null)[] = [];
    for (let n = at + 1; n <= lines.length; n++) {
      writeFileSync(path, lines.slice(0, n).join("\n") + "\n");
      const e = findSession(home, f.sessionId, { fs: nodeFs })!;
      const w = view(loadSessionDir(e.dir, { manifest: BUILTIN })).window;
      const pct = new HeaderCache(nodeFs).header(e).contextPct;
      expect(pct, `line ${n}`).toBe(w.usageKnown ? w.usagePercentage : null);
      seen.push(pct);
    }
    expect(seen).not.toContain(20);
  } finally {
    removeHome(home);
  }
});

it("AC-01 the session list and the ledger agree on the context percentage of every fixture", () => {
  for (const [name, f] of Object.entries(listing().fixtures)) {
    const e = findSession(FIXTURE_STORE, f.sessionId, { fs: nodeFs });
    if (!e) continue;
    const w = view(loadSessionDir(e.dir, { manifest: BUILTIN })).window;
    expect(new HeaderCache(nodeFs).header(e).contextPct, name).toBe(w.usageKnown ? w.usagePercentage : null);
  }
});
