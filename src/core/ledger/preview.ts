// Rule R-6: during the first turn there is no breakdown and no session_start. An earlier session
// on the host with the same agent and workspace offers its always-on split as a labeled preview.
import type { SessionEntry } from "../store/discovery.js";
import type { FsPort } from "../store/fsport.js";
import type { CompiledManifest } from "../manifest/index.js";
import type { Block } from "../types.js";
import { view } from "./ledger.js";
import { loadSessionDir } from "./load.js";

const MAX_CANDIDATES = 5;
const MAX_BYTES = 64 * 1024 * 1024;

export interface Preview {
  sourceSessionId: string;
  sourceTitle: string;
  blocks: Block[];
}

export function previewFor(target: SessionEntry, all: SessionEntry[], manifest: CompiledManifest, fs: FsPort): Preview | null {
  const created = (e: SessionEntry) => Date.parse(e.meta.createdAt ?? "") || e.mtimeMs;
  const candidates = all
    .filter((e) => e.id !== target.id && e.meta.agent === target.meta.agent && e.meta.workspace === target.meta.workspace && created(e) <= created(target) && e.size <= MAX_BYTES)
    .sort((a, b) => created(b) - created(a))
    .slice(0, MAX_CANDIDATES);
  for (const c of candidates) {
    const v = view(loadSessionDir(c.dir, { manifest, fs }));
    if (!v.blocks.some((b) => b.id === "kiroInstructions:system" && b.provenance.chars === "derived")) continue;
    const blocks = v.blocks
      .filter((b) => b.inWindow && b.group === "always-on")
      .map((b) => {
        const { ref: _ref, ...rest } = b;
        return { ...rest, provenance: { chars: "estimated" as const, tokens: "estimated" as const }, meta: { ...b.meta, preview: true } };
      });
    return { sourceSessionId: c.id, sourceTitle: c.meta.title, blocks };
  }
  return null;
}
