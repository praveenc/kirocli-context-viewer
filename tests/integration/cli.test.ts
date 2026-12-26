import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseArgs, UsageError } from "../../src/cli/kcv.js";
import { REPO, removeHome, sleep, tempHome } from "../helpers/live-writer.js";

let home = "";
afterEach(() => removeHome(home));

const kcv = (args: string[]) => spawnSync(process.execPath, ["--import", "tsx", join(REPO, "src", "cli", "kcv.ts"), ...args], { encoding: "utf8", cwd: REPO });

describe("command line", () => {
  it("AC-16 there is no option that binds another address", () => {
    for (const f of [["--host", "0.0.0.0"], ["--bind", "0.0.0.0"], ["--address", "::"], ["--listen", "0.0.0.0:4680"]]) {
      expect(() => parseArgs(f)).toThrow(UsageError);
      const r = kcv(f);
      expect(r.status).toBe(2);
      expect(r.stderr).toMatch(/unknown option/);
    }
  });

  it("AC-16 serve prints the URL and the loopback address it bound", async () => {
    home = tempHome();
    const child = spawn(process.execPath, ["--import", "tsx", join(REPO, "src", "cli", "kcv.ts"), "--port", "0", "--kiro-home", home, "--session", "sess_01000000-0000-4000-8000-000000000001"], { cwd: REPO });
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString()));
    const deadline = Date.now() + 15_000;
    while (!/#\/s\//.test(out) && Date.now() < deadline) await sleep(50);
    child.kill("SIGTERM");
    expect(out).toMatch(/^kcv listening on 127\.0\.0\.1:\d+$/m);
    expect(out).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/#\/s\/sess_01000000-0000-4000-8000-000000000001$/m);
  });

  it("AC-16 flags are validated", () => {
    for (const bad of [["--port="], ["--port", ""], ["--kiro-home="]]) expect(() => parseArgs(bad), bad.join(" ")).toThrow(/needs a value/);
    for (const bad of [["--open=no"], ["doctor", "--json=x"], ["--version=1"]]) expect(() => parseArgs(bad), bad.join(" ")).toThrow(/takes no value/);
    expect(parseArgs([]).command).toBe("serve");
    expect(parseArgs(["--port", "5000"]).port).toBe(5000);
    expect(parseArgs(["--port=0"]).port).toBe(0);
    expect(() => parseArgs(["--port", "70000"])).toThrow(/--port/);
    expect(() => parseArgs(["--session", "../../etc"])).toThrow(/--session/);
    expect(() => parseArgs(["doctor", "--limit", "0"])).toThrow(/--limit/);
    expect(parseArgs(["doctor", "--json", "--limit", "5"])).toMatchObject({ command: "doctor", json: true, limit: 5 });
    expect(kcv(["--help"]).stdout).toMatch(/Usage:/);
    expect(kcv(["--version"]).stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("AC-16 each command rejects the flags of the other command in both forms (#37)", () => {
    for (const bad of [["--limit", "5"], ["--limit=5"], ["--json"], ["--json=x"]]) expect(() => parseArgs(bad), bad.join(" ")).toThrow(/apply|applies to kcv doctor only/);
    for (const bad of [["--port", "5000"], ["--port=5000"], ["--open"], ["--session=sess_01000000-0000-4000-8000-000000000001"]])
      expect(() => parseArgs(["doctor", ...bad]), bad.join(" ")).toThrow(/appl(y|ies) to kcv only/);
    expect(parseArgs(["serve", "--open", "--port=0"])).toMatchObject({ command: "serve", open: true, port: 0 });
    expect(parseArgs(["doctor", "--kiro-home", "/tmp", "--limit=3"])).toMatchObject({ command: "doctor", limit: 3 });
    expect(kcv(["--limit=5"]).status).toBe(2);
  });
});
