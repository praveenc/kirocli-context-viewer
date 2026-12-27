// Core types. Shapes follow docs/spec.md sections 6 and 11.3 and docs/ledger-contract.md.
// This file holds types only, so every layer can import it.

export type Provenance = "reported" | "derived" | "estimated";

export type GroupId = "always-on" | "on-demand" | "conversation" | "tool-io" | "other";

/** Block type id from the manifest, for example "tool.result". */
type BlockTypeId = string;

/** Breakdown category names written by kiro-cli 3.14 in usage_summary.contextBreakdown. */
export type CategoryId =
  | "kiroInstructions"
  | "toolSpecs"
  | "mcpTools"
  | "agentsIndex"
  | "skillsIndex"
  | "powersIndex"
  | "steering"
  | "skills"
  | "memory"
  | "workspace"
  | "attachedFiles"
  | "history"
  | "toolIO"
  | "other";

export const CATEGORY_IDS: readonly CategoryId[] = [
  "kiroInstructions",
  "toolSpecs",
  "mcpTools",
  "agentsIndex",
  "skillsIndex",
  "powersIndex",
  "steering",
  "skills",
  "memory",
  "workspace",
  "attachedFiles",
  "history",
  "toolIO",
  "other",
];

/** The parts of the agent harness that put tokens in the window. The UI colors and filters by part. */
export const ASPECTS = [
  "System prompt",
  "Tool schemas",
  "Skills",
  "Steering",
  "Files",
  "Conversation",
  "Tool calls",
  "Tool output",
  "Sub-agents",
  "Other",
] as const;

export type Aspect = (typeof ASPECTS)[number];

/** "m" for messages.jsonl, "s/<subExecutionId>" for a child file. */
type FileKey = string;

export type BlockStatus = "ok" | "failed" | "denied" | "cancelled" | "missing" | "pending";

type Scope = "main" | { subExecutionId: string; agent: string };

type MetaValue = string | number | boolean;

/** The tool call a block belongs to. The call block and its result block carry the same values. */
export interface CallInfo {
  /** The shared id of a call and its result: the block id of the call. */
  id: string;
  /** Tool label, for example "fs_read" or "docs-server::search_docs". */
  tool: string;
  /** MCP server. Absent for a built-in tool. */
  server?: string;
  /** The main argument: a path, a command, a query. Redacted, at most 200 characters. */
  target: string;
  /** Why the call failed, was blocked or was cancelled. */
  reason?: string;
  /** Tool ids that this call loaded, for example "docs-server::fetch_page". */
  loads?: string[];
  /** The skill that this call loaded. */
  skill?: string;
  /** The arguments ask for part of the output: a line range, a maximum, or a filter such as head. */
  limited?: true;
}

/** One section of a skill, or one tool of a loaded schema. */
export interface BlockPart {
  /** A redacted heading, or a tool name without its server. */
  name: string;
  chars: number;
  /** MCP server of a loaded tool. */
  server?: string;
}

interface ContentRef {
  file: FileKey;
  byteOffset: number;
  byteLength: number;
}

export interface Block {
  id: string;
  type: BlockTypeId;
  group: GroupId;
  category: CategoryId;
  title: string;
  chars: number;
  tokens: number;
  pctOfWindow: number;
  pctOfUsed: number;
  provenance: { chars: Provenance; tokens: Provenance };
  status?: BlockStatus;
  turnIndex?: number;
  requestIndex?: number;
  /** Session-wide request number, from 1. 0 for what loads before the first request. Main blocks only. */
  request?: number;
  timestamp?: string;
  inWindow: boolean;
  /** The first request that no longer had this block: a compaction, a revert or an agent change removed it. */
  evictedAt?: number;
  scope: Scope;
  ref?: ContentRef;
  call?: CallInfo;
  /** Keyed hash of the content. Equal hashes mean equal content. It changes with each start of the viewer. */
  hash?: string;
  /** What is inside a skill body or a loaded tool schema. Main blocks only. */
  parts?: BlockPart[];
  meta: Record<string, MetaValue>;
}

export interface CategoryState {
  id: CategoryId;
  reportedChars: number;
  countedChars: number;
  tokens: number;
  percentOfUsed: number;
  overCounted: boolean;
}

export interface Residual {
  category: CategoryId;
  reported: number;
  counted: number;
}

export interface MediaState {
  images: number;
  imageBytes: number;
  documents: number;
  documentBytes: number;
}

/** Tokens per group. */
export type GroupTokens = Record<GroupId, number>;

export interface WindowState {
  sizeTokens: number;
  sizeProvenance: Provenance;
  usedTokens: number;
  usagePercentage: number;
  usageKnown: boolean;
  usedProvenance: Provenance;
  /** Milliseconds between the latest anchor timestamp and the latest event timestamp. */
  anchorAgeMs: number;
  epoch: number;
  hasBreakdown: boolean;
  /** Tokens per group now: the sum of the in-window main blocks. */
  groups: GroupTokens;
  categories: CategoryState[];
  residuals: Residual[];
  media?: MediaState;
}

export interface Credits {
  main: number;
  delegated: number;
  auxiliary: number;
  total: number;
}

interface ToolCounts {
  total: number;
  ok: number;
  failed: number;
  denied: number;
  cancelled: number;
  missing: number;
  pending: number;
}

export interface TurnSummary {
  index: number;
  /** The first line of the prompt that opened the turn, redacted. */
  prompt: string;
  turnId?: string;
  startedAt?: string;
  endedAt?: string;
  stopReason?: string;
  status?: string;
  credits: number | null;
  requests: number;
  /** "reported" from usage_summary; "derived" when counted from the contextUsage lines (#39). */
  requestsProvenance: Provenance;
  elapsedMs?: number;
  model: string;
  agent: string;
  approvalWaitMs: number;
  contextPct: number | null;
  tools: ToolCounts;
  live: boolean;
}

export interface Marker {
  kind: "model" | "agent";
  from: string;
  to: string;
  turnIndex: number;
  line: number;
}

export interface UsagePoint {
  line: number;
  /** Session-wide request number, from 1. */
  request: number;
  timestamp?: string;
  turnIndex: number;
  usagePercentage: number | null;
  placeholder: boolean;
  /** Credits of this model request: the rise of `creditSplit.main` since the previous point (derived). `null` when no `creditSplit` came first. */
  credits: number | null;
  /** Tokens per group when this request was recorded. */
  groups: GroupTokens;
  /** Tokens per block type when this request was recorded. A type with no tokens is absent. */
  byType: Record<BlockTypeId, number>;
  /** Tokens in the window when this request was recorded: the sum of `byType`. */
  used: number;
}

type ActivityKind =
  | "tool"
  | "skill"
  | "steering"
  | "hook"
  | "subagent_start"
  | "subagent_end"
  | "compaction"
  | "revert";

export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  line: number;
  timestamp?: string;
  turnIndex: number;
  tool?: string;
  name?: string;
  agent?: string;
  status?: BlockStatus | string;
  blockId?: string;
  subExecutionId?: string;
}

export interface Diagnostics {
  lines: number;
  malformedLines: number;
  unknownTypes: Record<string, number>;
  missingFields: Record<string, number>;
  eventTypes: Record<string, number>;
}

export type LiveState = "live" | "recent" | "idle";

export interface SessionHeader {
  id: string;
  title: string;
  agent: string;
  model: string;
  effort: string;
  workspace: string;
  live: LiveState;
  lastActivity: string;
  createdAt?: string;
  contextPct: number | null;
  credits: Credits | null;
  subExecutions: string[];
}

export interface SubLedgerSummary {
  subExecutionId: string;
  agent: string;
  model: string;
  blocks: number;
  chars: number;
  tokens: number;
  status?: BlockStatus;
  parentBlockId?: string;
}

// ---------- components and consumers ----------

type ComponentKind = "system" | "specs" | "steering" | "index" | "memory" | "workspace" | "skill" | "hook" | "server" | "unattributed";

/** What one row of the ranked list stands for. */
export type ConsumerKind = ComponentKind | "calls" | "failures" | "blocks" | "subagent" | "tool" | "type";

/** How the ranked list groups the blocks. */
export type ConsumerMode = "item" | "tool" | "server" | "type";

export interface Hint {
  /** "warn" marks waste. "info" is advice. */
  level: "warn" | "info";
  text: string;
}

/** One row of the ranked list, with its totals over the in-window main blocks. */
export interface Consumer {
  /** Unique within one mode. For a component it is the component id. */
  id: string;
  mode: ConsumerMode;
  kind: ConsumerKind;
  name: string;
  /** The group of the largest block. */
  group: GroupId;
  tokens: number;
  pctOfWindow: number;
  provenance: Provenance;
  blocks: number;
  calls: number;
  failedCalls: number;
  failedTokens: number;
  /** The largest block. */
  topBlockId: string;
  hint?: Hint;
  /** MCP servers: tokens of the tool specs known to belong to it, or null when Kiro CLI does not split them. */
  specTokens?: number | null;
}

/** The largest consumers of each mode, precomputed on the server. */
export type ConsumerTotals = Record<ConsumerMode, { total: number; rows: Consumer[] }>;

/** One load of a component. */
export interface ComponentLoad {
  /** 0 when it loaded at startup. */
  turnIndex: number;
  request: number;
  blockId?: string;
  tokens: number;
  inWindow: boolean;
}

export interface ComponentSummary {
  id: string;
  kind: ComponentKind;
  name: string;
  tokens: number;
  chars: number;
  provenance: Provenance;
  blockIds: string[];
  loads: ComponentLoad[];
  /** The block that holds the content, when the store has it. */
  contentBlockId?: string;
}

/** One tool of an MCP server, as far as the session shows it. */
export interface ServerTool {
  name: string;
  calls: number;
  /** Tokens of its spec when the session loaded it, else null: Kiro CLI does not report it. */
  specTokens: number | null;
}

/** One category that part of the unattributed tokens come from. */
interface UnattributedPart {
  category: CategoryId;
  reported: number;
  found: number;
  left: number;
}

export interface HookRun {
  blockId: string;
  turnIndex: number;
  request: number;
  status?: string;
  trigger?: string;
  /** The nearest tool call. Kiro CLI does not record the link, so it is inferred. */
  callId?: string;
  callTitle?: string;
}

export interface ComponentDetail extends ComponentSummary {
  content?: BlockContent;
  server?: { tools: ServerTool[]; calls: number; callTokens: number; specTokens: number | null; allServersSpecTokens: number };
  hook?: { actionType?: string; runs: HookRun[] };
  unattributed?: { split: boolean; parts: UnattributedPart[] };
}

/** The always-on blocks at the first anchor after the always-on split (FR-11). */
export interface StartupSnapshot {
  /** Main-file line of the anchor the sizes come from. */
  line: number;
  turnIndex: number;
  usagePercentage: number;
  blocks: Block[];
}

export interface Snapshot {
  session: SessionHeader;
  window: WindowState;
  blocks: Block[];
  turns: TurnSummary[];
  credits: Credits | null;
  markers: Marker[];
  usage: UsagePoint[];
  activity: ActivityItem[];
  subLedgers: SubLedgerSummary[];
  diagnostics: Diagnostics;
  startup: StartupSnapshot | null;
  consumers: ConsumerTotals;
  manifestVersion: string;
  seq: number;
}

/** The stored fields of a session header. They can change while the session is open. */
export type HeaderMeta = Pick<SessionHeader, "title" | "agent" | "model" | "effort" | "workspace">;

export interface Delta {
  seq: number;
  session?: HeaderMeta;
  added: Block[];
  updated: (Partial<Block> & { id: string })[];
  evicted: string[];
  removed: string[];
  window?: WindowState;
  turns?: TurnSummary[];
  credits?: Credits | null;
  activity?: ActivityItem[];
  markers?: Marker[];
  usage?: UsagePoint[];
  subLedgers?: SubLedgerSummary[];
  diagnostics?: Diagnostics;
  startup?: StartupSnapshot | null;
  consumers?: ConsumerTotals;
}

// ---------- manifest ----------

export interface ManifestMatch {
  /** Normalized event kind from the adapter, for example "tool_result". */
  event: string;
  /** Flat fields of the event view (listed in manifest/builtin.ts); every entry must equal. */
  where?: Record<string, string | number | boolean>;
}

export interface BlockTypeDef {
  id: BlockTypeId;
  group: GroupId;
  label: string;
  icon: string;
  color: string;
  category: CategoryId;
  /** The harness part that the UI counts this type in. Without one, the category decides (`aspectOf`). */
  aspect?: Aspect;
  match?: ManifestMatch | ManifestMatch[];
  description?: string;
}

export interface Manifest {
  schema: 1;
  version?: string;
  types: BlockTypeDef[];
  windowSizes?: Record<string, number>;
}

/** A run of lines with the same shape in a long text. Lines count from 0; `end` is exclusive. */
export interface TextSection {
  label: string;
  start: number;
  end: number;
  /** Share of all lines, 0 to 1. */
  share: number;
}

/** Part of a long text, for the inspector's first look. */
export interface TextPart {
  from: number;
  lines: string[];
}

/** The response of a block or spill content read (server to web). */
export interface BlockContent {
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
  /** Lines of the whole text after redaction. Text and markdown only. */
  lineCount?: number;
  sections?: TextSection[];
  /** Set by a range read or a first look: `content` is then empty and these lines are what was read. */
  parts?: TextPart[];
}

/** The always-on split of an earlier session with the same agent and workspace (rule R-6). */
export interface Preview {
  sourceSessionId: string;
  sourceTitle: string;
  blocks: Block[];
}
