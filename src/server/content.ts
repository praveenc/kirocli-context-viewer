// Block content reads for drill-down (T3.3). The block id is looked up in the ledger; the file is
// chosen from the directory listing; the bytes come from the block's recorded byte range.
import { join } from "node:path";
import { extractContent } from "../core/adapter/content.js";
import { redactContent, redactText } from "../core/redact/index.js";
import { listSubExecutions, listToolOutputs, type SessionEntry } from "../core/store/discovery.js";
import type { FsPort } from "../core/store/fsport.js";
import type { Block } from "../core/types.js";
import { BUILTIN_MANIFEST } from "../core/manifest/builtin.js";

const MAX_LINE = 8 * 1024 * 1024;
const MAX_SPILL = 4 * 1024 * 1024;

export interface ContentResponse {
  id: string;
  type: string;
  title: string;
  contentType: "json" | "markdown" | "text";
  content: string;
  redacted: boolean;
  findings: { kind: string; length: number }[];
  revealed: boolean;
  chars: number;
  note?: string;
  spill?: { name: string; url: string };
}

export type ContentResult = { ok: true; body: ContentResponse } | { ok: false; status: number; reason: string };

function describe(b: Block): string {
  const t = BUILTIN_MANIFEST.types.find((x) => x.id === b.type);
  if (b.id.startsWith("unattributed:")) {
    return "No block on disk explains this part of the category. The size is kiro-cli's reported figure minus the blocks the viewer found.";
  }
  return t?.description ?? "kiro-cli records only the size of this part of the window, not its text.";
}

function linePath(entry: SessionEntry, file: string, fs: FsPort): string | null {
  if (file === "m") return entry.messagesPath;
  if (!file.startsWith("s/")) return null;
  const id = file.slice(2);
  return listSubExecutions(entry.dir, fs).includes(id) ? join(entry.dir, "sub-executions", `${id}.jsonl`) : null;
}

export function readContent(entry: SessionEntry, b: Block, opts: { reveal: boolean; fs: FsPort; sessionId: string }): ContentResult {
  const base = { id: b.id, type: b.type, title: b.title, chars: b.chars, revealed: opts.reveal };
  if (!b.ref) {
    return { ok: true, body: { ...base, contentType: "text", content: "", redacted: false, findings: [], revealed: false, note: describe(b) } };
  }
  const path = linePath(entry, b.ref.file, opts.fs);
  if (!path) return { ok: false, status: 404, reason: "no such file" };
  if (b.ref.byteLength > MAX_LINE) return { ok: false, status: 413, reason: "block too large to show" };
  const bytes = opts.fs.readRange(path, b.ref.byteOffset, b.ref.byteLength);
  if (!bytes || bytes.length !== b.ref.byteLength) return { ok: false, status: 409, reason: "the file changed; reload the session" };
  const raw = extractContent(bytes, { type: b.type, meta: b.meta });
  if (!raw) return { ok: false, status: 409, reason: "the line no longer matches the block; reload the session" };
  const text = raw.json ? JSON.stringify(raw.value, null, 2) : String(raw.value);
  let body: ContentResponse;
  if (opts.reveal) {
    const contentType = raw.json ? "json" : redactContent(text).contentType;
    body = { ...base, contentType, content: raw.json || contentType !== "json" ? text : JSON.stringify(JSON.parse(text), null, 2), redacted: false, findings: [] };
  } else {
    const r = redactContent(text);
    body = { ...base, contentType: r.contentType, content: r.text, redacted: r.findings.length > 0, findings: r.findings };
  }
  if (raw.note) body.note = raw.note;
  const spill = typeof b.meta.spill === "string" ? b.meta.spill : undefined;
  if (spill && listToolOutputs(entry.dir, opts.fs).includes(spill)) {
    body.spill = { name: spill, url: `/api/sessions/${opts.sessionId}/spill/${encodeURIComponent(spill)}` };
  }
  return { ok: true, body };
}

export function readSpill(entry: SessionEntry, name: string, opts: { reveal: boolean; fs: FsPort }): ContentResult {
  if (!listToolOutputs(entry.dir, opts.fs).includes(name)) return { ok: false, status: 404, reason: "no such tool output" };
  const path = join(entry.dir, "tool-outputs", name);
  const st = opts.fs.stat(path);
  if (!st?.isFile) return { ok: false, status: 404, reason: "no such tool output" };
  const len = Math.min(st.size, MAX_SPILL);
  const buf = opts.fs.readRange(path, 0, len) ?? Buffer.alloc(0);
  const text = buf.toString("utf8");
  const r = opts.reveal ? { text, findings: [] } : redactText(text);
  const body: ContentResponse = {
    id: `spill:${name}`,
    type: "tool.output",
    title: name,
    contentType: "text",
    content: r.text,
    redacted: r.findings.length > 0,
    findings: r.findings,
    revealed: opts.reveal,
    chars: text.length,
    note: `The full tool output that kiro-cli saved to disk. It is not in the window: only the inline part of the result is.${st.size > len ? ` Shows the first ${len} of ${st.size} bytes.` : ""}`,
  };
  return { ok: true, body };
}
