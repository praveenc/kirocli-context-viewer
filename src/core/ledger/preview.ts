// Rule R-6: during the first turn there is no breakdown and no session_start. An earlier session
// on the host with the same agent and workspace offers its always-on split as a labeled preview.
import type { SessionEntry } from "../store/discovery.js";
import type { FsPort } from "../store/fsport.js";
import type { CompiledManifest } from "../manifest/index.js";
import type { Preview } from "../types.js";
import { view, type LedgerView } from "./ledger.js";
import { loadSessionDirAsync } from "./load.js";

// D-45 limits.
const MAX_CANDIDATES = 5;
const MAX_BYTES = 64 * 1024 * 1024;

/** The earlier sessions that may give the preview of `target`, newest first. */
export function previewCandidates(target: SessionEntry, all: SessionEntry[]): SessionEntry[] {
  const created = (e: SessionEntry) => Date.parse(e.meta.createdAt ?? "") || e.mtimeMs;
  return all
    .filter((e) => e.id !== target.id && e.meta.agent === target.meta.agent && e.meta.workspace === target.meta.workspace && created(e) <= created(target) && e.size <= MAX_BYTES)
    .sort((a, b) => created(b) - created(a))
    .slice(0, MAX_CANDIDATES);
}

function previewOf(c: SessionEntry, v: LedgerView): Preview | null {
  if (!v.blocks.some((b) => b.id === "kiroInstructions:system" && b.provenance.chars === "derived")) return null;
  const blocks = v.blocks
    .filter((b) => b.inWindow && b.group === "always-on")
    .map((b) => {
      const { ref: _ref, ...rest } = b;
      return { ...rest, provenance: { chars: "estimated" as const, tokens: "estimated" as const }, meta: { ...b.meta, preview: true } };
    });
  return { sourceSessionId: c.id, sourceTitle: c.meta.title, blocks };
}

/** The preview from the first candidate that has a derived system prompt, or null. Reads asynchronously. */
export async function previewFrom(candidates: SessionEntry[], manifest: CompiledManifest, fs: FsPort): Promise<Preview | null> {
  for (const c of candidates) {
    const p = previewOf(c, view(await loadSessionDirAsync(c.dir, { manifest, fs })));
    if (p) return p;
  }
  return null;
}
