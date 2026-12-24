// Provenance of the window size (#44, D-11): kiro-cli wrote it, the manifest's model table gave it, or neither.
import { describe, expect, it } from "vitest";
import { createLedger, view } from "../../src/core/ledger/ledger.js";
import { BUILTIN_MANIFEST } from "../../src/core/manifest/builtin.js";
import { compileManifest } from "../../src/core/manifest/index.js";

const manifest = compileManifest({ ...BUILTIN_MANIFEST, windowSizes: { "model-a": 200_000 } });
const size = (model: string, windowTokens?: number) => {
  const session = { id: "sess_00000000-0000-4000-8000-000000000000", title: "", agent: "", model, effort: "", workspace: "", ...(windowTokens ? { windowTokens } : {}) };
  const w = view(createLedger({ manifest, session })).window;
  return [w.sizeTokens, w.sizeProvenance];
};

describe("window size provenance", () => {
  it("AC-07 a size kiro-cli wrote is reported, a size from the model table is derived, and the default is estimated (#44)", () => {
    expect(size("model-a", 1_000_000)).toEqual([1_000_000, "reported"]);
    expect(size("model-a")).toEqual([200_000, "derived"]);
    expect(size("model-b")).toEqual([1_000_000, "estimated"]);
  });
});
