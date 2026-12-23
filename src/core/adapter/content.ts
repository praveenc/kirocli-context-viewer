// Content of one block, read from its line on request (drill-down). Field names of the store
// live here because this is the adapter. Returns raw text; the server redacts it.
import { textOf } from "./kiro3.js";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

export interface RawContent {
  /** The text that counts toward the window, or a JSON value. */
  value: string | unknown;
  /** True when value is a parsed JSON value rather than text. */
  json: boolean;
  /** A note that explains what the content is when it is not the block's own text. */
  note?: string;
}

export interface ContentTarget {
  type: string;
  meta: Record<string, string | number | boolean>;
}

function docContent(list: unknown, id: string): string | undefined {
  if (!Array.isArray(list)) return undefined;
  for (const d of list) if (isObj(d) && (d.id === id || d.displayName === id) && typeof d.content === "string") return d.content;
  return undefined;
}

/** Extract the content of a block from the bytes of the line it was made from. */
export function extractContent(line: Buffer, target: ContentTarget): RawContent | null {
  let env: unknown;
  try {
    env = JSON.parse(line.toString("utf8"));
  } catch {
    return null;
  }
  if (!isObj(env)) return null;
  const p = isObj(env.payload) ? env.payload : {};
  const type = p.type;
  const docId = typeof target.meta.docId === "string" ? target.meta.docId : undefined;
  switch (type) {
    case "user":
    case "assistant":
    case "agent_note":
      return { value: textOf(p.content), json: false };
    case "tool_call": {
      const args = isObj(p.args) ? Object.fromEntries(Object.entries(p.args).filter(([k]) => k !== "_meta")) : (p.args ?? {});
      return { value: args, json: true };
    }
    case "tool_result":
      return typeof p.content === "string" ? { value: p.content, json: false } : { value: p.content ?? "", json: true };
    case "steering_inclusion": {
      const c = docId ? docContent(p.documents, docId) : undefined;
      return c === undefined ? null : { value: c, json: false };
    }
    case "session_start": {
      if (target.type === "resource.agent_file") {
        return { value: "", json: false, note: "kiro-cli inlines agent file resources into the system instructions. The store records their size, not a separate copy." };
      }
      if (docId) {
        const c = docContent(p.steeringDocuments, docId);
        return c === undefined ? null : { value: c, json: false };
      }
      return {
        value: textOf(p.content),
        json: false,
        note: "The agent prompt as kiro-cli recorded it, with inlined file resources and memory. The block size excludes those parts and adds the session context note (rule R-4).",
      };
    }
    case "sub_agent_start":
      return { value: textOf(p.prompt), json: false };
    case "sub_agent_complete":
      return { value: textOf(p.response ?? p.errorMessage ?? ""), json: false };
    case "ContextualHookInvoked":
      return { value: { name: p.name, hookActionType: p.hookActionType, status: p.status }, json: true, note: "kiro-cli records that the hook ran, not its output." };
    default:
      return { value: p, json: true };
  }
}
