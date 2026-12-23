import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { formatDoctor, runDoctor } from "../../src/cli/doctor.js";
import { addReconciliation } from "../../src/cli/reconcile.js";
import { REPO, fixtureDir, listing, removeHome, tempHome } from "../helpers/live-writer.js";

let home = "";
afterEach(() => removeHome(home));

/** Strings of fixture content that must never appear in doctor output. */
function contentSamples(): string[] {
  const out: string[] = [];
  const secrets = JSON.parse(readFileSync(join(REPO, "fixtures", "secrets.json"), "utf8")) as { secrets: { value: string }[] };
  for (const s of secrets.secrets) out.push(s.value);
  for (const name of Object.keys(listing().fixtures)) {
    const lines = readFileSync(join(fixtureDir(name), "messages.jsonl"), "utf8").split("\n");
    for (const l of lines) {
      try {
        const p = (JSON.parse(l) as { payload?: { content?: unknown; title?: unknown } }).payload;
        for (const v of [p?.content, p?.title]) if (typeof v === "string" && v.length >= 12) out.push(v.slice(0, 40));
      } catch {
        /* malformed fixture lines are expected in f07 */
      }
    }
    const meta = JSON.parse(readFileSync(join(fixtureDir(name), "session.json"), "utf8")) as { id: string; title: string; workspacePaths: string[] };
    out.push(meta.id, meta.title, meta.workspacePaths[0]!);
  }
  return out;
}

describe("kcv doctor", () => {
  it("AC-28 reports unknown types and missing fields for the drift fixture", () => {
    home = tempHome();
    const r = runDoctor(home);
    expect(r.sessionsScanned).toBe(9);
    expect(r.unknownTypes).toEqual({ context_probe: 2 });
    expect(r.missingFields).toMatchObject({ "user.content": 1, "tool_call.toolName": 1, "envelope.payload.type": 2 });
    expect(r.malformedLines).toBe(1);
    expect(r.partialLastLines).toBe(1);
    expect(r.newKeys.some((k) => k.type === "tool_call" && k.key === "kind")).toBe(true);
    expect(r.newSessionKeys).toHaveProperty("status");
  });

  it("AC-28 prints no content: no prompt, result, title, secret, session id or path", () => {
    home = tempHome();
    const text = formatDoctor(addReconciliation(home));
    const json = JSON.stringify(addReconciliation(home));
    const leaks = contentSamples().filter((s) => text.includes(s) || json.includes(s));
    expect(leaks).toEqual([]);
    expect(text).not.toContain(home);
  });

  it("AC-28 the command line runs read-only and exits 0", () => {
    home = tempHome();
    const r = spawnSync(process.execPath, ["--import", "tsx", join(REPO, "src", "cli", "kcv.ts"), "doctor", "--kiro-home", home, "--json"], { encoding: "utf8", cwd: REPO });
    expect(r.status).toBe(0);
    const report = JSON.parse(r.stdout) as { unknownTypes: Record<string, number>; reconciliation: { r4: { checks: number; within2: number } } };
    expect(report.unknownTypes).toEqual({ context_probe: 2 });
    expect(report.reconciliation.r4.checks).toBeGreaterThan(0);
    expect(report.reconciliation.r4.within2).toBe(report.reconciliation.r4.checks);
  });

  it("AC-28 a bad option exits 2 with the usage text", () => {
    const r = spawnSync(process.execPath, ["--import", "tsx", join(REPO, "src", "cli", "kcv.ts"), "doctor", "--bind", "0.0.0.0"], { encoding: "utf8", cwd: REPO });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("unknown option: --bind");
  });
});
