#!/usr/bin/env node
// kcv: the command line. `kcv [serve]` starts the viewer; `kcv doctor` checks the store.
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { SESSION_ID_RE } from "../core/store/ids.js";
import { formatDoctor } from "./doctor.js";
import { viewerVersion } from "../core/version.js";

export interface Args {
  command: "serve" | "doctor" | "help" | "version";
  port: number;
  kiroHome: string;
  session?: string;
  open: boolean;
  limit: number;
  json: boolean;
}

const NO_VALUE = new Set(["--help", "-h", "--version", "--open", "--json"]);

export class UsageError extends Error {}

export const USAGE = `Usage:
  kcv [serve] [--port 4680] [--kiro-home ~/.kiro] [--session <id>] [--open]
  kcv doctor [--kiro-home ~/.kiro] [--limit 150] [--json]
  kcv --help | --version

The server binds 127.0.0.1 only. To view from another machine, use an SSH local port forward.
`;

function expandHome(p: string): string {
  return p === "~" ? homedir() : p.startsWith("~/") ? join(homedir(), p.slice(2)) : p;
}

export function parseArgs(argv: string[]): Args {
  const a: Args = { command: "serve", port: 4680, kiroHome: join(homedir(), ".kiro"), open: false, limit: 150, json: false };
  const rest = [...argv];
  if (rest[0] && !rest[0].startsWith("-")) {
    const c = rest.shift()!;
    if (c !== "serve" && c !== "doctor") throw new UsageError(`unknown command: ${c}`);
    a.command = c;
  }
  const value = (flag: string): string => {
    const v = rest.shift();
    if (v === undefined || v.startsWith("--")) throw new UsageError(`${flag} needs a value`);
    return v;
  };
  const seen = new Set<string>();
  let extra: string | undefined;
  while (rest.length) {
    const f = rest.shift()!;
    const [name, inline] = f.includes("=") ? [f.slice(0, f.indexOf("=")), f.slice(f.indexOf("=") + 1)] : [f, undefined];
    seen.add(name);
    if (inline !== undefined && NO_VALUE.has(name)) extra ??= name;
    const v = (): string => {
      const s = inline ?? value(name);
      if (!s.trim()) throw new UsageError(`${name} needs a value`);
      return s;
    };
    switch (name) {
      case "--help":
      case "-h":
        a.command = "help";
        break;
      case "--version":
        a.command = "version";
        break;
      case "--port": {
        const n = Number(v());
        if (!Number.isInteger(n) || n < 0 || n > 65535) throw new UsageError("--port must be an integer from 0 to 65535");
        a.port = n;
        break;
      }
      case "--kiro-home":
        a.kiroHome = resolve(expandHome(v()));
        break;
      case "--session": {
        const s = v();
        if (!SESSION_ID_RE.test(s)) throw new UsageError("--session must look like sess_<uuid>");
        a.session = s;
        break;
      }
      case "--open":
        a.open = true;
        break;
      case "--limit": {
        const n = Number(v());
        if (!Number.isInteger(n) || n < 1) throw new UsageError("--limit must be a positive integer");
        a.limit = n;
        break;
      }
      case "--json":
        a.json = true;
        break;
      default:
        throw new UsageError(`unknown option: ${name}`);
    }
  }
  // Each command takes only its own flags, in both the "--flag value" and "--flag=value" forms.
  const only = { serve: ["--port", "--session", "--open"], doctor: ["--limit", "--json"] } as const;
  for (const [cmd, flags] of Object.entries(only)) {
    const wrong = a.command !== cmd && (a.command === "serve" || a.command === "doctor") ? flags.filter((x) => seen.has(x)) : [];
    if (wrong.length) throw new UsageError(`${wrong.join(" and ")} ${wrong.length > 1 ? "apply" : "applies"} to kcv${cmd === "serve" ? "" : ` ${cmd}`} only`);
  }
  if (extra) throw new UsageError(`${extra} takes no value`);
  return a;
}

export async function main(argv: string[]): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    if (e instanceof UsageError) {
      process.stderr.write(`kcv: ${e.message}\n\n${USAGE}`);
      return 2;
    }
    throw e;
  }
  if (args.command === "help") {
    process.stdout.write(USAGE);
    return 0;
  }
  if (args.command === "version") {
    process.stdout.write(`${viewerVersion()}\n`);
    return 0;
  }
  if (args.command === "doctor") {
    const { addReconciliation } = await import("./reconcile.js");
    const report = addReconciliation(args.kiroHome, { limit: args.limit });
    process.stdout.write(args.json ? JSON.stringify(report, null, 2) + "\n" : formatDoctor(report));
    return 0;
  }
  const { serve } = await import("../server/serve.js");
  return serve(args);
}

const isMain = process.argv[1] && /kcv(\.[jt]s)?$/.test(process.argv[1]);
if (isMain) {
  main(process.argv.slice(2)).then(
    (code) => {
      if (code !== -1) process.exitCode = code;
    },
    (e: unknown) => {
      process.stderr.write(`kcv: ${(e as Error).message}\n`);
      process.exitCode = 1;
    },
  );
}
