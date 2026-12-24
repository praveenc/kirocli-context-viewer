// Cache of startup previews (issue #45). A preview reads up to 5 earlier sessions (D-45), so the
// server keeps the result until a source file, the target or the manifest changes.
import { join } from "node:path";
import type { CompiledManifest } from "../core/manifest/index.js";
import { previewCandidates, previewFrom } from "../core/ledger/preview.js";
import type { SessionEntry } from "../core/store/discovery.js";
import type { FsPort } from "../core/store/fsport.js";
import type { Preview } from "../core/types.js";

const MAX_ENTRIES = 32;

export class PreviewCache {
  /** Insertion order is recency order: a hit moves its key to the end. */
  private readonly entries = new Map<string, Promise<Preview | null>>();

  constructor(
    private readonly fs: FsPort,
    private readonly max = MAX_ENTRIES,
  ) {}

  get(target: SessionEntry, all: SessionEntry[], manifest: CompiledManifest): Promise<Preview | null> {
    const candidates = previewCandidates(target, all);
    const key = JSON.stringify([target.id, manifest.version, candidates.map((c) => this.stamp(c))]);
    const hit = this.entries.get(key);
    if (hit) {
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit;
    }
    const p = previewFrom(candidates, manifest, this.fs);
    this.entries.set(key, p);
    p.catch(() => {
      if (this.entries.get(key) === p) this.entries.delete(key);
    });
    while (this.entries.size > this.max) {
      const oldest = this.entries.keys().next().value as string;
      this.entries.delete(oldest);
    }
    return p;
  }

  /** The path, size and mtime of every file a candidate's ledger is built from. */
  private stamp(c: SessionEntry): (string | number)[] {
    const out: (string | number)[] = [c.id, c.messagesPath, c.size, c.mtimeMs];
    const files = [join(c.dir, "session.json"), ...c.subExecutions.map((id) => join(c.dir, "sub-executions", `${id}.jsonl`))];
    for (const p of files) {
      const s = this.fs.stat(p);
      out.push(p, s?.size ?? -1, s?.mtimeMs ?? -1);
    }
    return out;
  }
}
