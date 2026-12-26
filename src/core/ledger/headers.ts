// Session headers for the picker (FR-1): context percentage and credits from the tail of each
// trace, cached by size and mtime, so the list does not parse every file in full.
import type { SessionEntry } from "../store/discovery.js";
import type { FsPort } from "../store/fsport.js";
import type { Credits, SessionHeader } from "../types.js";
import { decodeLine } from "../adapter/kiro3.js";
import { LineFramer } from "../tail/framer.js";

const TAIL_BYTES = 256 * 1024;

interface Stats {
  stamp: string;
  contextPct: number | null;
  credits: Credits | null;
}

export class HeaderCache {
  private readonly cache = new Map<string, Stats>();

  constructor(private readonly fs: FsPort) {}

  private stats(e: SessionEntry): Stats {
    const stamp = `${e.size}:${e.mtimeMs}`;
    const hit = this.cache.get(e.messagesPath);
    if (hit && hit.stamp === stamp) return hit;
    const start = Math.max(0, e.size - TAIL_BYTES);
    const buf = this.fs.readRange(e.messagesPath, start, e.size - start) ?? Buffer.alloc(0);
    // Skip the first partial line when the read starts mid-file.
    let from = 0;
    if (start > 0) {
      const nl = buf.indexOf(0x0a);
      from = nl < 0 ? buf.length : nl + 1;
    }
    let contextPct: number | null = null;
    let credits: Credits | null = null;
    let placeholderArmed = false;
    for (const l of new LineFramer(start + from).push(buf.subarray(from))) {
      if (l.length === 0) continue;
      const d = decodeLine(l.bytes, { line: 0, offset: l.offset, length: l.length });
      if (!d.ok) continue;
      if (d.event.kind === "context_usage") {
        // The first 20 after a compaction is a placeholder, not a measurement (contract section 8).
        if (!placeholderArmed || d.event.usagePercentage !== 20) contextPct = d.event.usagePercentage;
        placeholderArmed = false;
      }
      if (d.event.kind === "usage_summary" && d.event.breakdown) contextPct = d.event.breakdown.usagePercentage ?? contextPct;
      if (d.event.kind === "tombstone" && d.event.tombstone === "summarization") {
        contextPct = null;
        placeholderArmed = true;
      }
      if (d.event.kind === "credit_split") {
        const { main, delegated, auxiliary } = d.event;
        credits = { main, delegated, auxiliary, total: main + delegated + auxiliary };
      }
    }
    const s = { stamp, contextPct, credits };
    this.cache.set(e.messagesPath, s);
    return s;
  }

  header(e: SessionEntry): SessionHeader {
    const s = this.stats(e);
    const h: SessionHeader = {
      id: e.id,
      title: e.meta.title,
      agent: e.meta.agent,
      model: e.meta.model,
      effort: e.meta.effort,
      workspace: e.meta.workspace,
      live: e.live,
      lastActivity: new Date(e.mtimeMs).toISOString(),
      contextPct: s.contextPct,
      credits: s.credits,
      subExecutions: [...e.subExecutions],
    };
    if (e.meta.createdAt) h.createdAt = e.meta.createdAt;
    return h;
  }
}
