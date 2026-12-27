// session.json decoding. Field names of kiro-cli 3.14 live here and in kiro3.ts only.
import { redactText } from "../redact/index.js";
import type { SessionMeta } from "./events.js";

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** Normalize a model name: "qdev::Claude Opus 5-5" becomes "claude-opus-5.5" (contract section 11). */
export function normModel(name: unknown): string {
  if (typeof name !== "string" || !name.trim()) return "";
  const i = name.lastIndexOf("::");
  const n = (i >= 0 ? name.slice(i + 2) : name).trim().toLowerCase();
  return n.replace(/\s+/g, "-").replace(/(?<=\d)-(?=\d)/g, ".");
}

/** Decode a parsed session.json. Unknown or missing fields become empty strings. */
export function decodeSessionJson(raw: unknown, fallbackId = ""): SessionMeta {
  const o = isObj(raw) ? raw : {};
  const kiro = isObj(o._meta) && isObj(o._meta.kiro) ? o._meta.kiro : {};
  const ws = Array.isArray(o.workspacePaths) ? o.workspacePaths : [];
  const cat = isObj(o.skillCatalogueContextWindow) ? o.skillCatalogueContextWindow : {};
  const meta: SessionMeta = {
    id: str(o.id) ?? fallbackId,
    title: redactText(str(o.title) ?? "").text,
    agent: str(o.agentMode) ?? str(kiro.modeId) ?? "",
    model: normModel(o.modelId),
    effort: str(o.effortLevel) ?? "",
    workspace: str(ws[0]) ?? "",
  };
  const created = str(o.createdAt);
  const modified = str(o.lastModifiedAt);
  if (created) meta.createdAt = created;
  if (modified) meta.lastModifiedAt = modified;
  if (typeof cat.tokens === "number" && cat.tokens > 0) meta.windowTokens = cat.tokens;
  return meta;
}

/** Keys of session.json that the adapter reads. Used by kcv doctor to report drift. */
export const SESSION_JSON_KEYS = [
  "id",
  "title",
  "agentMode",
  "modelId",
  "effortLevel",
  "workspacePaths",
  "createdAt",
  "lastModifiedAt",
  "skillCatalogueContextWindow",
  "_meta",
] as const;
