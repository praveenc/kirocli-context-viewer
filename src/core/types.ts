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

/** "m" for messages.jsonl, "s/<subExecutionId>" for a child file. */
type FileKey = string;

export type BlockStatus = "ok" | "failed" | "denied" | "cancelled" | "missing" | "pending";

type Scope = "main" | { subExecutionId: string; agent: string };

type MetaValue = string | number | boolean;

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
  timestamp?: string;
  inWindow: boolean;
  scope: Scope;
  ref?: ContentRef;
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
  timestamp?: string;
  turnIndex: number;
  usagePercentage: number | null;
  placeholder: boolean;
  /** Credits of this model request: the rise of `creditSplit.main` since the previous point (derived). `null` when no `creditSplit` came first. */
  credits: number | null;
}

export type ActivityKind =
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
  manifestVersion: string;
  seq: number;
}

export interface Delta {
  seq: number;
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
}

// ---------- manifest ----------

export interface ManifestMatch {
  /** Normalized event kind from the adapter, for example "tool_result". */
  event: string;
  /** Dotted path into the event fields; every entry must equal. */
  where?: Record<string, string | number | boolean>;
}

export interface BlockTypeDef {
  id: BlockTypeId;
  group: GroupId;
  label: string;
  icon: string;
  color: string;
  category: CategoryId;
  match?: ManifestMatch | ManifestMatch[];
  charsFrom?: string;
  titleFrom?: string;
  description?: string;
}

export interface Manifest {
  schema: 1;
  version?: string;
  types: BlockTypeDef[];
  windowSizes?: Record<string, number>;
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
}

/** The always-on split of an earlier session with the same agent and workspace (rule R-6). */
export interface Preview {
  sourceSessionId: string;
  sourceTitle: string;
  blocks: Block[];
}
