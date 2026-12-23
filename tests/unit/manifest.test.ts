import { mkdtempSync, rmSync, writeFileSync, utimesSync } from "node:fs";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { BUILTIN, loadManifest, tryManifest } from "../../src/core/manifest/index.js";
import { BUILTIN_MANIFEST, ICONS } from "../../src/core/manifest/builtin.js";
import { ManifestWatcher } from "../../src/core/manifest/watch.js";
import { loadSessionDir } from "../../src/core/ledger/load.js";
import { view } from "../../src/core/ledger/ledger.js";
import { nodeFs } from "../../src/core/store/fsport.js";
import { calibrated, registerEstimator, unregisterEstimator, estimatorFor, type TokenEstimator } from "../../src/core/tokens/index.js";
import { REPO, fixtureDir } from "../helpers/live-writer.js";

let dir = "";
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = "";
});

const bashResults = {
  schema: 1,
  types: [
    {
      id: "tool.result.shell",
      group: "tool-io",
      category: "toolIO",
      label: "Shell output",
      icon: "terminal",
      color: "#123456",
      match: { event: "tool_result", where: { tool: "execute_bash" } },
    },
  ],
};

function withFile(content: string): string {
  dir = mkdtempSync(join(tmpdir(), "kcv-manifest-"));
  const p = join(dir, "block-types.json");
  writeFileSync(p, content);
  return p;
}

describe("manifest", () => {
  it("AC-13 a user manifest adds a block type with no code change", () => {
    const m = loadManifest(withFile(JSON.stringify(bashResults)), nodeFs);
    expect(m.userError).toBeUndefined();
    expect(m.userTypes).toBe(1);
    const before = view(loadSessionDir(fixtureDir("f02-tools"), { manifest: BUILTIN }));
    const after = view(loadSessionDir(fixtureDir("f02-tools"), { manifest: m }));
    const shell = after.blocks.filter((b) => b.type === "tool.result.shell");
    const wasShell = before.blocks.filter((b) => b.type === "tool.result" && b.meta.tool === "execute_bash");
    expect(shell.map((b) => b.id).sort()).toEqual(wasShell.map((b) => b.id).sort());
    expect(shell.length).toBe(4);
    // Totals are unchanged: the new type only relabels blocks of the same category.
    expect(after.window.usedTokens).toBeCloseTo(before.window.usedTokens, 9);
    expect(after.blocks.filter((b) => b.type === "tool.result" && b.meta.tool === "execute_bash")).toEqual([]);
  });

  it("AC-13 a user entry with a built-in id overrides only the fields it names", () => {
    const r = tryManifest({ schema: 1, types: [{ id: "tool.result", color: "#abcdef" }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const t = r.compiled.byId.get("tool.result")!;
    expect(t.color).toBe("#abcdef");
    expect(t.label).toBe("Tool result");
    expect(r.compiled.manifest.types.length).toBe(BUILTIN_MANIFEST.types.length);
  });

  const bad: [string, unknown, RegExp][] = [
    ["wrong schema", { schema: 2, types: [] }, /schema: must be 1/],
    ["types not an array", { schema: 1, types: {} }, /types: must be an array/],
    ["bad color", { schema: 1, types: [{ ...bashResults.types[0], color: "red" }] }, /types\[0\]\.color/],
    ["unknown icon", { schema: 1, types: [{ ...bashResults.types[0], icon: "rocket" }] }, /types\[0\]\.icon/],
    ["unknown group", { schema: 1, types: [{ ...bashResults.types[0], group: "misc" }] }, /types\[0\]\.group/],
    ["unknown category", { schema: 1, types: [{ ...bashResults.types[0], category: "cache" }] }, /types\[0\]\.category/],
    ["bad id", { schema: 1, types: [{ ...bashResults.types[0], id: "Bad Id" }] }, /types\[0\]\.id/],
    ["duplicate id", { schema: 1, types: [bashResults.types[0], bashResults.types[0]] }, /duplicates tool\.result\.shell/],
    ["unknown match event", { schema: 1, types: [{ ...bashResults.types[0], match: { event: "nope" } }] }, /match\.event/],
    ["object in where", { schema: 1, types: [{ ...bashResults.types[0], match: { event: "tool_result", where: { tool: {} } } }] }, /where\.tool/],
    ["unknown key", { schema: 1, types: [{ ...bashResults.types[0], script: "x" }] }, /types\[0\]\.script: unknown key/],
  ];
  for (const [name, raw, reason] of bad) {
    it(`AC-13 a bad manifest is rejected with a reason: ${name}`, () => {
      const r = tryManifest(raw);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(reason);
      const loaded = loadManifest(withFile(JSON.stringify(raw)), nodeFs);
      expect(loaded.userError).toMatch(/user manifest rejected/);
      expect(loaded.version).toBe(BUILTIN.version);
    });
  }

  it("AC-13 invalid JSON and a missing file keep the built-in manifest", () => {
    const m = loadManifest(withFile("{ not json"), nodeFs);
    expect(m.userError).toMatch(/not valid JSON/);
    expect(m.version).toBe(BUILTIN.version);
    expect(loadManifest(join(tmpdir(), "kcv-no-such-dir", "x.json"), nodeFs)).toBe(BUILTIN);
  });

  it("AC-13 the watcher reloads a changed user manifest without a restart", () => {
    const p = withFile(JSON.stringify({ schema: 1, types: [] }));
    const w = new ManifestWatcher(p);
    const seen: string[] = [];
    w.on("change", (m: { version: string }) => seen.push(m.version));
    writeFileSync(p, JSON.stringify(bashResults));
    const later = new Date(Date.now() + 5000);
    utimesSync(p, later, later);
    w.check();
    expect(seen).toHaveLength(1);
    expect(w.current.byId.has("tool.result.shell")).toBe(true);
    writeFileSync(p, "{ broken");
    utimesSync(p, new Date(Date.now() + 9000), new Date(Date.now() + 9000));
    w.check();
    expect(w.current.userError).toMatch(/not valid JSON/);
    expect(w.current.byId.has("tool.result.shell")).toBe(false);
  });

  it("AC-13 every built-in type has a distinct color and a known icon with a label", () => {
    const colors = new Set(BUILTIN_MANIFEST.types.map((t) => t.color.toLowerCase()));
    expect(colors.size).toBe(BUILTIN_MANIFEST.types.length);
    for (const t of BUILTIN_MANIFEST.types) {
      expect((ICONS as readonly string[]).includes(t.icon)).toBe(true);
      expect(t.label.length).toBeGreaterThan(0);
    }
  });
});

describe("token estimator", () => {
  const stub: TokenEstimator = { id: "stub", estimate: (chars) => chars };

  it("AC-14 a stub estimator changes estimated token values", () => {
    const a = view(loadSessionDir(fixtureDir("f06-first-turn"), { manifest: BUILTIN }));
    const b = view(loadSessionDir(fixtureDir("f06-first-turn"), { manifest: BUILTIN, estimator: stub }));
    const pa = a.blocks.find((x) => x.type === "assistant.reasoning")!;
    const pb = b.blocks.find((x) => x.type === "assistant.reasoning")!;
    expect(pa.tokens).toBeCloseTo(260 / 2.6, 6);
    expect(pb.tokens).toBe(260);
    // The anchored total is kiro-cli's figure and does not depend on the estimator.
    expect(b.window.usedTokens).toBe(a.window.usedTokens);
  });

  it("AC-14 the estimator is selected per model id", () => {
    expect(estimatorFor("claude-opus-5.5")).toBe(calibrated);
    registerEstimator("claude-opus-5.5", stub);
    try {
      expect(estimatorFor("claude-opus-5.5")).toBe(stub);
      const v = view(loadSessionDir(fixtureDir("f06-first-turn"), { manifest: BUILTIN }));
      expect(v.blocks.find((x) => x.type === "assistant.reasoning")!.tokens).toBe(260);
    } finally {
      unregisterEstimator("claude-opus-5.5");
    }
  });

  it("AC-14 no UI code refers to the estimator", () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of readdirSync(d)) {
        const p = join(d, e);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e)) files.push(p);
      }
    };
    try {
      walk(join(REPO, "src", "web"));
    } catch {
      /* no UI yet */
    }
    for (const f of files) expect(readFileSync(f, "utf8")).not.toMatch(/core\/tokens|TokenEstimator|estimatorFor/);
  });
});
