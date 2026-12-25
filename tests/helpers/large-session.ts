// A large session made of one fixture's main file repeated, for the 40 MB tests (#45, #65).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fixtureDir } from "./live-writer.js";

/**
 * Write `session.json` (the fixture's, with `header` merged in) and a `messages.jsonl` of at least
 * `bytes` bytes made of whole copies of the fixture's `messages.jsonl` into `dir`, read from the
 * fixture in `home`. Returns the size of the main file.
 */
export function writeRepeatedSession(home: string, fixture: string, dir: string, header: Record<string, unknown> = {}, bytes = 40 * 1024 * 1024): number {
  const src = fixtureDir(fixture, home);
  mkdirSync(dir, { recursive: true });
  const meta = JSON.parse(readFileSync(join(src, "session.json"), "utf8")) as Record<string, unknown>;
  writeFileSync(join(dir, "session.json"), JSON.stringify({ ...meta, ...header }));
  const once = readFileSync(join(src, "messages.jsonl"));
  const main = Buffer.concat(Array.from({ length: Math.ceil(bytes / once.length) }, () => once));
  writeFileSync(join(dir, "messages.jsonl"), main);
  return main.length;
}
