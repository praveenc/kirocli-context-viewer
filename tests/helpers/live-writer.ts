// Test helpers that build throwaway kiro homes from the locked fixtures and write to them live.
// Nothing here writes under fixtures/ or under a real ~/.kiro.
import { cpSync, mkdtempSync, mkdirSync, openSync, readFileSync, writeFileSync, writeSync, closeSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const FIXTURE_STORE = join(REPO, "fixtures", "store");

interface Listing {
  deadPid: number;
  fixtures: Record<string, { sessionId: string; path: string; children: string[]; toolOutputs: string[]; notes: string }>;
}

export function listing(): Listing {
  return JSON.parse(readFileSync(join(REPO, "fixtures", "fixtures.json"), "utf8")) as Listing;
}

export function fixtureDir(name: string, home = FIXTURE_STORE): string {
  const f = listing().fixtures[name];
  if (!f) throw new Error(`unknown fixture ${name}`);
  return join(home, f.path);
}

/** Copy the fixture store into a new temporary kiro home and return its path. */
export function tempHome(prefix = "kcv-home-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  cpSync(FIXTURE_STORE, dir, { recursive: true });
  return dir;
}

export function removeHome(dir: string): void {
  if (dir.startsWith(tmpdir())) rmSync(dir, { recursive: true, force: true });
}

/** Mark a session live in a temporary home: a lease with a live pid and a fresh mtime. */
export function makeLive(home: string, fixture: string, pid = process.pid): void {
  const f = listing().fixtures[fixture]!;
  writeFileSync(join(home, "session-leases", `${f.sessionId}.lease`), JSON.stringify({ v: 1, pid, instanceId: "test", acquiredAt: new Date().toISOString() }) + "\n");
  const now = new Date();
  utimesSync(join(home, f.path, "messages.jsonl"), now, now);
}

export interface WriterOptions {
  /** Delay between lines in ms. */
  intervalMs?: number;
  /** Write each line in two parts with this delay between them. 0 writes whole lines. */
  splitMs?: number;
  /** Lines of the source fixture to copy before the timed appends start. */
  preload?: number;
}

/**
 * Starts a new live session in `home` with the header of `fixture` and appends its lines on a
 * schedule. Returns the new session id and a function that appends one more line.
 */
export class LiveWriter {
  readonly sessionId: string;
  readonly dir: string;
  readonly file: string;
  private readonly lines: string[];
  private pos = 0;

  constructor(readonly home: string, fixture: string, sessionId?: string) {
    const src = fixtureDir(fixture);
    const header = JSON.parse(readFileSync(join(src, "session.json"), "utf8")) as Record<string, unknown>;
    this.sessionId = sessionId ?? `sess_${crypto.randomUUID()}`;
    this.dir = join(home, "sessions", "0affffffffffffff", this.sessionId);
    this.file = join(this.dir, "messages.jsonl");
    mkdirSync(join(this.dir, "sub-executions"), { recursive: true });
    mkdirSync(join(home, "session-leases"), { recursive: true });
    writeFileSync(join(this.dir, "session.json"), JSON.stringify({ ...header, id: this.sessionId, title: `Live copy of ${fixture}` }, null, 2));
    writeFileSync(this.file, "");
    writeFileSync(join(home, "session-leases", `${this.sessionId}.lease`), JSON.stringify({ v: 1, pid: process.pid, acquiredAt: new Date().toISOString() }));
    this.lines = readFileSync(join(src, "messages.jsonl"), "utf8").split(/(?<=\n)/).filter((l) => l.endsWith("\n"));
  }

  get remaining(): number {
    return this.lines.length - this.pos;
  }

  /** Append raw text to the trace file. */
  appendRaw(text: string): void {
    const fd = openSync(this.file, "a");
    try {
      writeSync(fd, text);
    } finally {
      closeSync(fd);
    }
  }

  /** Append the next fixture line. Returns the line, or undefined at the end. */
  async next(splitMs = 0): Promise<string | undefined> {
    const l = this.lines[this.pos++];
    if (l === undefined) return undefined;
    if (splitMs > 0) {
      const cut = Math.max(1, Math.floor(l.length / 2));
      this.appendRaw(l.slice(0, cut));
      await sleep(splitMs);
      this.appendRaw(l.slice(cut));
    } else {
      this.appendRaw(l);
    }
    return l;
  }

  async run(o: WriterOptions = {}): Promise<void> {
    for (let i = 0; i < (o.preload ?? 0); i++) await this.next();
    while (this.remaining > 0) {
      await this.next(o.splitMs ?? 0);
      await sleep(o.intervalMs ?? 100);
    }
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// CLI: tsx tests/helpers/live-writer.ts <kiro-home> <fixture> [intervalMs] [splitMs]
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [home, fixture, interval, split] = process.argv.slice(2);
  if (!home || !fixture) {
    console.error("usage: live-writer <kiro-home> <fixture> [intervalMs] [splitMs]");
    process.exit(2);
  }
  if (resolve(home).startsWith(FIXTURE_STORE)) {
    console.error("refusing to write into fixtures/store");
    process.exit(2);
  }
  const w = new LiveWriter(home, fixture);
  console.log(w.sessionId);
  await w.run({ intervalMs: Number(interval ?? 200), splitMs: Number(split ?? 0) });
}
