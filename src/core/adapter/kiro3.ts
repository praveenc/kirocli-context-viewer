// kiro-cli 3.x line decoding. This module and session.ts are the only places that know the
// field names of the V3 store (spec C-5). Everything downstream reads normalized Events.
import { contentHash } from "../hash.js";
import { redactTitle } from "../redact/index.js";
import type { AgentFile, Breakdown, BreakdownCategory, Decoded, Event, EventBody, LinePos, PolicyDenial, SteeringDoc } from "./events.js";
import { normModel } from "./session.js";

type Obj = Record<string, unknown>;

export const ADAPTER_ID = "kiro-cli-3.x";

/** The kiro-cli major.minor this viewer was checked against (README, fixtures). */
export const CHECKED_KIRO_CLI = "3.14";

/** Event types the adapter knows. Anything else becomes an `unknown` event. */
const KNOWN_TYPES = [
  "agent_note",
  "user",
  "turn_start",
  "steering_inclusion",
  "ContextualHookInvoked",
  "assistant",
  "tool_call",
  "pending_interaction",
  "interaction_resolved",
  "tool_result",
  "session_metadata",
  "sub_agent_start",
  "sub_agent_complete",
  "usage_summary",
  "session_event",
  "turn_end",
  "session_start",
  "tombstone",
] as const;

const KNOWN = new Set<string>(KNOWN_TYPES);

/** Required payload fields per type (ledger contract section 3). */
const REQUIRED: Record<string, readonly string[]> = {
  user: ["content"],
  assistant: ["content"],
  tool_call: ["toolCallId", "toolName"],
  tool_result: ["toolCallId", "content"],
  session_metadata: ["key", "value"],
  sub_agent_start: ["subSessionId", "prompt"],
  sub_agent_complete: ["subSessionId"],
  tombstone: ["kind"],
};

const KIRO_META_READ = ["_meta.kiro.agentSubtaskId", "_meta.kiro.agentMode", "_meta.kiro.serverName", "_meta.kiro.disclosedContext", "_meta.kiro.policyDenial", "_meta.kiro.syntheticUserMessageReason"];

/** Payload keys the adapter reads per type. kcv doctor reports keys outside this list as new. */
export const READ_KEYS: Record<string, readonly string[]> = {
  agent_note: ["type", "content"],
  user: ["type", "content", "images", "documents", "source", "_meta", "executionId", "subExecutionId", ...KIRO_META_READ],
  turn_start: ["type", "executionId", "turnId"],
  steering_inclusion: ["type", "documents", "executionId", "subExecutionId"],
  ContextualHookInvoked: ["type", "name", "status", "hookActionType", "executionId", "subExecutionId"],
  assistant: ["type", "operationType", "content", "reasoningModelId", "responseMessageId", "_meta", "executionId", "subExecutionId", ...KIRO_META_READ],
  tool_call: ["type", "toolCallId", "toolName", "args", "status", "title", "_meta", "executionId", "subExecutionId", ...KIRO_META_READ],
  pending_interaction: ["type", "toolCallId", "interactionType", "executionId", "subExecutionId"],
  interaction_resolved: ["type", "toolCallId", "outcome", "selectedOption", "executionId", "subExecutionId"],
  tool_result: ["type", "toolCallId", "content", "success", "durationMs", "images", "_meta", "executionId", "subExecutionId", ...KIRO_META_READ],
  session_metadata: ["type", "key", "value"],
  sub_agent_start: ["type", "subSessionId", "subAgentName", "prompt", "executionId", "parentExecutionId"],
  sub_agent_complete: ["type", "subSessionId", "response", "errorMessage", "status", "executionId", "parentExecutionId"],
  usage_summary: ["type", "status", "elapsedTime", "requestIds", "promptTurnSummaries", "contextBreakdown", "executionId"],
  session_event: ["type", "category", "executionId"],
  turn_end: ["type", "stopReason", "executionId"],
  session_start: ["type", "content", "agentType", "steeringDocuments", "composition"],
  tombstone: ["type", "kind", "effectiveFromMessageId", "metadata"],
};

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const kiroMeta = (p: Obj): Obj => (isObj(p._meta) && isObj(p._meta.kiro) ? p._meta.kiro : {});

/** text(content) from the ledger contract section 2. */
export function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map(textOf).filter((t) => t).join("\n");
  if (isObj(content)) return typeof content.text === "string" ? content.text : "";
  return "";
}

/** ser(v): compact JSON; drops a top-level _meta key of an object. */
export function ser(v: unknown): string {
  if (isObj(v) && "_meta" in v) {
    const { _meta: _drop, ...rest } = v;
    return JSON.stringify(rest);
  }
  return JSON.stringify(v ?? {}) ?? "";
}

const IMAGE_BYTES = /("kind":"bytes","data":)\[[\d,]*\]/g;
const SOFT_JSON = /"(?:isError|success)"\s*:\s*(?:true|false)|"status"\s*:\s*"(?:error|failed)"/;
const EXIT_CODE = /Exit Code: (-?\d+)/g;
const SPILL = /tool-outputs\/([\w.-]{1,255})/;
const PURPOSE_KEYS = ["__tool_use_purpose", "description", "explanation"];

/** Content text of a tool result: a string as is, anything else serialized. */
function resultText(content: unknown): string {
  return typeof content === "string" ? content : JSON.stringify(content ?? "") ?? "";
}

/** A JSON object result that reports failure inside a successful call (contract section 7 step 2). */
function softFailure(text: string): string | undefined {
  if (!text.startsWith("{") || !SOFT_JSON.test(text)) return undefined;
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isObj(o)) return undefined;
  if (o.isError === true) return "MCP error";
  if (o.success === false) return "the tool reported a failure";
  if (isObj(o.content) && o.content.success === false) return "the tool reported a failure";
  if (o.status === "error" || o.status === "failed") {
    // A status alone can be data, for example the state of a build. It needs an error text next to it (D-146).
    const text = [o.error, o.message].find((x): x is string => typeof x === "string" && x.trim() !== "");
    if (text) return redactTitle(firstLine(text));
  }
  return undefined;
}

function argSummary(args: unknown): string {
  if (!isObj(args)) return typeof args === "string" ? args : "";
  let a: Obj = args;
  if (isObj(a.arguments)) a = a.arguments;
  // A file tool can carry a subcommand next to its path ("create"): the path says more.
  if (typeof a.command === "string" && typeof a.path === "string" && a.path) return a.path;
  for (const k of ["command", "path", "pattern", "query", "url", "tool_id", "name"]) {
    const v = a[k];
    if (typeof v === "string" && v) return v;
  }
  if (Array.isArray(a.tool_ids)) return a.tool_ids.filter((x) => typeof x === "string").join(", ");
  for (const k of PURPOSE_KEYS) {
    const v = args[k];
    if (typeof v === "string" && v) return v;
  }
  return "";
}

const TOOL_ID = /^[\w.-]{1,80}::[\w./-]{1,120}$/;
const LOAD_TOOLS = new Set(["tool_load", "load_resource"]);

const SKILL_ID = "skill::";

/** The tool ids that a tool-loading call names in its arguments, at the top level or in a list. A skill id names no tool. */
function loadedToolIds(toolName: string, args: unknown): string[] {
  if (!LOAD_TOOLS.has(toolName) || !isObj(args)) return [];
  const out = new Set<string>();
  for (const v of Object.values(args).flat()) if (typeof v === "string" && TOOL_ID.test(v) && !v.startsWith(SKILL_ID)) out.add(v);
  return [...out];
}

const LIMIT_KEY = /^(limit|head_?limit|max_?(items|results|lines|length|count|matches|depth)|page_?size|top_?k|start_?line|end_?line|line_?range|offset)$/i;
const LIMIT_COMMAND = /(^|[|;&]\s*)(head|tail)\b|\|\s*(grep|rg|jq|wc|cut|awk|sed)\b|--(max-items|max-count|max-results|limit|query|page-size|tail|lines)\b/;

/** Does a call ask for part of the output? Looks at the names of its arguments and at a shell command. */
function isLimited(args: unknown): boolean {
  if (Array.isArray(args)) return args.some(isLimited);
  if (!isObj(args)) return false;
  return Object.entries(args).some(([k, v]) => (LIMIT_KEY.test(k) && v !== null) || (k === "command" && typeof v === "string" && LIMIT_COMMAND.test(v)) || isLimited(v));
}

/**
 * The skill that a call loads. The store marks a skill load on the call, on its result, or on both
 * (D-30, D-147). A `load_resource` call with a skill id is a skill load also without a marker.
 */
function skillOfCall(toolName: string, args: unknown, marker: unknown): { name: string } | undefined {
  const a = isObj(args) ? args : {};
  if (isObj(marker) && (marker.type === "skill" || (marker.type === undefined && toolName === "disclose_context"))) return { name: str(marker.displayName) ?? str(a.name) ?? "" };
  const id = str(a.id);
  return toolName === "load_resource" && id?.startsWith(SKILL_ID) ? { name: id.slice(SKILL_ID.length) } : undefined;
}

function firstLine(s: string): string {
  const t = s.trimStart();
  const i = t.indexOf("\n");
  return i >= 0 ? t.slice(0, i) : t;
}

function steeringDocs(list: unknown): SteeringDoc[] {
  if (!Array.isArray(list)) return [];
  const out: SteeringDoc[] = [];
  for (const d of list) {
    if (typeof d === "string") {
      out.push({ id: d, displayName: d, scope: "global", chars: null });
    } else if (isObj(d)) {
      const id = str(d.id) ?? str(d.displayName) ?? "";
      const content = str(d.content);
      const doc: SteeringDoc = {
        id,
        displayName: str(d.displayName) ?? id,
        scope: d.scope === "workspace" ? "workspace" : "global",
        chars: content === undefined ? null : content.length,
      };
      if (content) doc.hash = contentHash(content);
      out.push(doc);
    }
  }
  return out;
}

function agentFiles(list: unknown): AgentFile[] {
  if (!Array.isArray(list)) return [];
  const out: AgentFile[] = [];
  for (const f of list) {
    if (!isObj(f)) continue;
    out.push({ name: str(f.name) ?? "", uri: str(f.uri) ?? str(f.name) ?? "", chars: num(f.chars) ?? 0 });
  }
  return out;
}

function breakdownOf(b: unknown, missing: string[] = []): Breakdown | undefined {
  if (!isObj(b) || !isObj(b.categories)) return undefined;
  const w = isObj(b.window) ? b.window : {};
  const m = isObj(b.media) ? b.media : {};
  const categories: Record<string, BreakdownCategory> = {};
  for (const [name, c] of Object.entries(b.categories)) {
    if (!isObj(c)) continue;
    const cat: BreakdownCategory = { chars: num(c.chars) ?? 0 };
    const count = num(c.count);
    if (count !== undefined) cat.count = count;
    const sub: Record<string, number> = {};
    for (const [k, v] of Object.entries(c)) {
      if (k !== "chars" && k !== "count" && k !== "percent" && typeof v === "number") sub[k] = v;
    }
    if (Object.keys(sub).length) cat.sub = sub;
    categories[name] = cat;
  }
  return {
    totalChars: num(b.totalChars) ?? Object.values(categories).reduce((a, c) => a + c.chars, 0),
    sizeTokens: num(w.sizeTokens) ?? 0,
    usagePercentage: num(w.usagePercentage) ?? (missing.push("usage_summary.contextBreakdown.window.usagePercentage"), null),
    categories,
    media: {
      images: num(m.images) ?? 0,
      imageBytes: num(m.imageBytes) ?? 0,
      documents: num(m.documents) ?? 0,
      documentBytes: num(m.documentBytes) ?? 0,
    },
  };
}

function policyDenial(v: unknown): PolicyDenial | undefined {
  if (!isObj(v)) return undefined;
  const rule = isObj(v.matchedRule) && Array.isArray(v.matchedRule.match) ? v.matchedRule.match.map(String).join(" ") : "";
  return { capability: str(v.capability) ?? "", rule };
}

/** Turn one payload into a normalized body. `missing` collects absent required fields. */
function decodePayload(type: string, p: Obj, missing: string[]): EventBody {
  const k = kiroMeta(p);
  const agentMode = str(k.agentMode);
  const withAgent = <T extends object>(o: T): T => (agentMode ? { ...o, agentMode } : o);
  switch (type) {
    case "agent_note": {
      const text = textOf(p.content);
      return { kind: "agent_note", chars: text.length };
    }
    case "user": {
      const text = textOf(p.content);
      const synthetic = p.source === "steer" || typeof k.syntheticUserMessageReason === "string";
      return withAgent({
        kind: "user" as const,
        chars: text.length,
        opensTurn: !synthetic,
        synthetic,
        images: Array.isArray(p.images) ? p.images.length : 0,
        documents: Array.isArray(p.documents) ? p.documents.length : 0,
        title: redactTitle(firstLine(text)),
      });
    }
    case "assistant": {
      const text = textOf(p.content);
      const op = p.operationType === "Reasoning" || p.operationType === "Summary" ? p.operationType : "Say";
      const body: EventBody = { kind: "assistant", op, chars: text.length, title: redactTitle(firstLine(text)) };
      const model = normModel(p.reasoningModelId);
      if (model) body.model = model;
      if (agentMode) body.agentMode = agentMode;
      return body;
    }
    case "tool_call": {
      const toolName = str(p.toolName) ?? "";
      const args = p.args;
      const argsText = ser(args);
      const loads = loadedToolIds(toolName, args);
      const skill = skillOfCall(toolName, args, k.disclosedContext);
      const body: EventBody = {
        kind: "tool_call",
        callId: str(p.toolCallId) ?? "",
        toolName,
        argsChars: argsText.length,
        summary: redactTitle(firstLine(argSummary(args) || loads.join(", ") || (skill?.name ?? "")), 200),
      };
      const status = str(p.status);
      if (status) body.status = status;
      const title = str(p.title);
      if (title) body.title = redactTitle(title);
      const server = str(k.serverName);
      if (server) body.serverName = server;
      if (isObj(args) && typeof args.tool_id === "string") body.mcpToolId = args.tool_id;
      if (skill) body.skill = skill;
      const pd = policyDenial(k.policyDenial);
      if (pd) body.policyDenial = pd;
      if (loads.length) body.loads = loads;
      if (isLimited(args)) body.limited = true;
      body.hash = contentHash(argsText);
      if (agentMode) body.agentMode = agentMode;
      return body;
    }
    case "tool_result": {
      const text = resultText(p.content);
      const body: EventBody = {
        kind: "tool_result",
        callId: str(p.toolCallId) ?? "",
        chars: text.length,
        success: p.success !== false,
        head: text.slice(0, 600).toLowerCase(),
        images: Array.isArray(p.images) ? p.images.length : 0,
      };
      const soft = p.success !== false ? softFailure(text) : undefined;
      if (soft) body.softFailure = soft;
      const dc = k.disclosedContext;
      if (isObj(dc) && dc.type === "skill") body.skill = { name: str(dc.displayName) ?? "" };
      const codes = [...text.matchAll(EXIT_CODE)];
      const last = codes.at(-1);
      if (last) body.exitCode = Number(last[1]);
      const spill = SPILL.exec(text);
      if (spill) body.spillName = spill[1]!;
      const d = num(p.durationMs);
      if (d !== undefined) body.durationMs = d;
      if (text) body.hash = contentHash(text);
      if (agentMode) body.agentMode = agentMode;
      return body;
    }
    case "pending_interaction":
      return { kind: "pending_interaction", callId: str(p.toolCallId) ?? "" };
    case "interaction_resolved": {
      return { kind: "interaction_resolved", callId: str(p.toolCallId) ?? "" };
    }
    case "session_metadata": {
      const key = str(p.key) ?? "";
      const v = isObj(p.value) ? p.value : {};
      if (key === "contextUsage") {
        const pct = num(v.usagePercentage);
        if (pct !== undefined) return { kind: "context_usage", usagePercentage: pct };
        missing.push("session_metadata.value.usagePercentage");
      }
      if (key === "creditSplit") {
        return { kind: "credit_split", main: num(v.main) ?? 0, delegated: num(v.delegated) ?? 0, auxiliary: num(v.auxiliary) ?? 0 };
      }
      return { kind: "metadata" };
    }
    case "turn_start":
      return { kind: "turn_start", executionId: str(p.executionId) ?? str(p.turnId) ?? "" };
    case "turn_end": {
      const stop = str(p.stopReason);
      return stop ? { kind: "turn_end", stopReason: stop } : { kind: "turn_end" };
    }
    case "session_event": {
      return { kind: "session_event" };
    }
    case "usage_summary": {
      const list = Array.isArray(p.promptTurnSummaries) ? p.promptTurnSummaries : [];
      const credits = list.filter((s) => isObj(s) && s.unit === "credit" && typeof s.usage === "number");
      const body: EventBody = {
        kind: "usage_summary",
        credits: credits.length ? credits.reduce((a, s) => a + ((s as Obj).usage as number), 0) : null,
        requests: Array.isArray(p.requestIds) ? p.requestIds.length : -1,
      };
      const e = num(p.elapsedTime);
      if (e !== undefined) body.elapsedMs = e;
      const s = str(p.status);
      if (s) body.status = s;
      const b = breakdownOf(p.contextBreakdown, missing);
      if (b) body.breakdown = b;
      return body;
    }
    case "steering_inclusion":
      return { kind: "steering_inclusion", docs: steeringDocs(p.documents) };
    case "ContextualHookInvoked": {
      const body: EventBody = { kind: "hook", name: str(p.name) ?? "" };
      const s = str(p.status);
      if (s) body.status = s;
      const at = str(p.hookActionType);
      if (at) body.actionType = at;
      return body;
    }
    case "session_start": {
      const c = isObj(p.composition) ? p.composition : {};
      const body: EventBody = {
        kind: "session_start",
        contentChars: textOf(p.content).length,
        steeringDocuments: steeringDocs(p.steeringDocuments),
        steeringFiles: agentFiles(c.steeringFiles),
        learningsChars: num(c.learningsChars) ?? 0,
        knowledgeChars: num(c.knowledgeChars) ?? 0,
      };
      return body;
    }
    case "tombstone": {
      const md = isObj(p.metadata) ? p.metadata : {};
      const comp = isObj(md.compaction) ? md.compaction : {};
      const body: EventBody = { kind: "tombstone", tombstone: str(p.kind) ?? "" };
      const ef = str(p.effectiveFromMessageId);
      if (ef) body.effectiveFrom = ef;
      const tb = num(comp.tokensBefore);
      if (tb !== undefined) body.tokensBefore = tb;
      return body;
    }
    case "sub_agent_start": {
      const prompt = textOf(p.prompt);
      return {
        kind: "sub_agent_start",
        subId: str(p.subSessionId) ?? "",
        agent: str(p.subAgentName) ?? "unknown",
        chars: prompt.length,
        title: redactTitle(firstLine(prompt)),
      };
    }
    case "sub_agent_complete": {
      const text = textOf(p.response ?? p.errorMessage ?? "");
      const s = str(p.status);
      return s ? { kind: "sub_agent_complete", subId: str(p.subSessionId) ?? "", status: s, chars: text.length } : { kind: "sub_agent_complete", subId: str(p.subSessionId) ?? "", chars: text.length };
    }
    default:
      return { kind: "unknown", eventType: type, chars: ser(p).length };
  }
}

/** Decode one framed line. `subExecutionId` marks a line of a child file. */
export function decodeLine(bytes: Buffer | string, pos: LinePos, subExecutionId?: string): Decoded {
  let text = typeof bytes === "string" ? bytes : bytes.toString("utf8");
  if (text.includes('"kind":"bytes"')) text = text.replace(IMAGE_BYTES, "$1[]"); // never decode image payloads
  let env: unknown;
  try {
    env = JSON.parse(text);
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (!isObj(env)) return { ok: false, reason: "malformed" };
  const p = env.payload;
  const fullPos: LinePos = { ...pos };
  const ts = str(env.timestamp);
  if (ts) fullPos.timestamp = ts;
  const envId = str(env.id);
  if (envId !== undefined) fullPos.envId = envId;
  const base = (body: EventBody, missing: string[]): Event => {
    const ev = { ...body, pos: fullPos } as Event;
    if (subExecutionId) ev.subExecutionId = subExecutionId;
    if (missing.length) ev.missing = missing;
    return ev;
  };
  if (!isObj(p) || typeof p.type !== "string") {
    return { ok: true, event: base({ kind: "unknown", eventType: "(none)", chars: ser(isObj(p) ? p : {}).length }, ["envelope.payload.type"]) };
  }
  const type = p.type;
  const missing: string[] = [];
  if (KNOWN.has(type)) {
    for (const f of REQUIRED[type] ?? []) if (!(f in p) || p[f] === null) missing.push(`${type}.${f}`);
    return { ok: true, event: base(decodePayload(type, p, missing), missing) };
  }
  return { ok: true, event: base({ kind: "unknown", eventType: type, chars: ser(p).length }, missing) };
}

/** Raw payload key shapes of one line, for kcv doctor. Values are never returned. */
export function keyShape(bytes: Buffer | string): { type: string; keys: Record<string, string> } | null {
  let env: unknown;
  try {
    env = JSON.parse(typeof bytes === "string" ? bytes : bytes.toString("utf8"));
  } catch {
    return null;
  }
  if (!isObj(env) || !isObj(env.payload)) return { type: "(none)", keys: {} };
  const p = env.payload;
  const keys: Record<string, string> = {};
  const kind = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
  for (const [k, v] of Object.entries(p)) keys[k] = kind(v);
  const k = kiroMeta(p);
  for (const [n, v] of Object.entries(k)) keys[`_meta.kiro.${n}`] = kind(v);
  const dc = isObj(k.disclosedContext) ? k.disclosedContext.type : undefined;
  if (typeof dc === "string" && /^[a-z_-]{1,24}$/.test(dc)) keys[`_meta.kiro.disclosedContext.type=${dc}`] = "string";
  return { type: typeof p.type === "string" ? p.type : "(none)", keys };
}
