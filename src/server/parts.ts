// What is inside a skill body or a loaded tool schema: section headings and tool names with sizes.
// Read from the block's own line, because the ledger holds no content.
import { redactText, redactTitle } from "../core/redact/index.js";
import type { SessionEntry } from "../core/store/discovery.js";
import type { FsPort } from "../core/store/fsport.js";
import { isCallBlock } from "../core/ledger/consumers.js";
import type { Block, BlockPart } from "../core/types.js";
import { readRaw } from "./content.js";

/** Sizes of the specs in the result of a tool-loading call, by tool name. Null when it names no tools. */
export function specSizes(text: string): Map<string, number> | null {
  let list: unknown;
  try {
    list = JSON.parse(text);
  } catch {
    try {
      list = text.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as unknown);
    } catch {
      return null;
    }
  }
  const out = new Map<string, number>();
  for (const x of Array.isArray(list) ? list : [list]) {
    const name = typeof x === "object" && x !== null ? (x as { name?: unknown }).name : undefined;
    if (typeof name === "string") out.set(name, JSON.stringify(x).length);
  }
  return out.size ? out : null;
}

/**
 * The sections of a markdown text, split at the highest heading level that gives more than one. The text is
 * redacted first; sizes are scaled back to `chars`, the size before redaction.
 */
export function skillSections(original: string, chars: number): BlockPart[] {
  const text = redactText(original).text;
  const heads: { level: number; name: string; at: number }[] = [];
  let at = 0;
  let fence = false;
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = fence ? null : /^(#{1,4})\s+(\S.*)$/.exec(line);
    if (m) heads.push({ level: m[1]!.length, name: redactTitle(m[2]!, 80), at });
    at += line.length + 1;
  }
  const level = [1, 2, 3, 4].find((l) => heads.filter((h) => h.level <= l).length > 1);
  if (level === undefined) return [];
  const cuts = heads.filter((h) => h.level <= level);
  if (cuts[0]!.at > 0) cuts.unshift({ level: 0, name: "Before the first heading", at: 0 });
  const scale = text.length > 0 ? chars / text.length : 0;
  return cuts.map((h, i) => ({ name: h.name, chars: ((cuts[i + 1]?.at ?? text.length) - h.at) * scale }));
}

function toolParts(b: Block, text: string): BlockPart[] {
  const part = (id: string, chars: number): BlockPart => {
    const i = id.indexOf("::");
    const server = i > 0 ? id.slice(0, i) : "tool";
    const p: BlockPart = { name: redactTitle(i > 0 ? id.slice(i + 2) : id), chars };
    // "tool::" is Kiro CLI's own namespace, not a server (D-106).
    if (server !== "tool") p.server = server;
    return p;
  };
  const loads = b.call?.loads ?? [];
  if (loads.length === 1) return [part(loads[0]!, b.chars)];
  return [...(specSizes(text) ?? [])].map(([name, chars]) => part(loads.find((id) => id === name || id.endsWith(`::${name}`)) ?? name, chars));
}

/** Adds `parts` to the blocks that have them. Each block is read once: `cache` lives as long as the ledger. */
export function addParts(blocks: Block[], entry: SessionEntry, fs: FsPort, cache: Map<string, BlockPart[]>): void {
  for (const b of blocks) {
    const skill = typeof b.meta.skill === "string";
    if (!b.ref || b.status !== "ok" || isCallBlock(b) || !(skill || b.call?.loads)) continue;
    let parts = cache.get(b.id);
    if (!parts) {
      let got: ReturnType<typeof readRaw>;
      try {
        got = readRaw(entry, { ...b, ref: b.ref }, fs);
      } catch {
        continue; // a read error: the next update tries again (D-121)
      }
      if (!got.ok) continue;
      const { value } = got.raw;
      parts = skill ? (typeof value === "string" ? skillSections(value, b.chars) : []) : toolParts(b, typeof value === "string" ? value : JSON.stringify(value));
      cache.set(b.id, parts);
    }
    if (parts.length) b.parts = parts;
  }
}
