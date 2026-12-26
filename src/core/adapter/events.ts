// Normalized events. The adapter turns kiro-cli lines into these shapes. Every other module reads
// these, never the raw field names, so a store change touches only src/core/adapter.

export interface LinePos {
  /** 0-based line index in its file. */
  line: number;
  /** Byte offset of the first byte of the line. */
  offset: number;
  /** Byte length of the line without the newline. */
  length: number;
  timestamp?: string;
  /** The envelope id. Not unique. */
  envId?: string;
}

export interface SteeringDoc {
  id: string;
  displayName: string;
  scope: "global" | "workspace";
  /** null when the document arrived as a URI only, or without content. */
  chars: number | null;
  hash?: string;
}

export interface AgentFile {
  name: string;
  uri: string;
  chars: number;
}

export interface BreakdownCategory {
  chars: number;
  count?: number;
  sub?: Record<string, number>;
}

export interface Breakdown {
  totalChars: number;
  sizeTokens: number;
  /** null when the breakdown has no window.usagePercentage. */
  usagePercentage: number | null;
  compacted: boolean;
  modelCalls: number;
  categories: Record<string, BreakdownCategory>;
  media: { images: number; imageBytes: number; documents: number; documentBytes: number };
}

export interface PolicyDenial {
  capability: string;
  rule: string;
}

export type EventBody =
  | { kind: "agent_note"; chars: number; model?: string }
  | { kind: "user"; chars: number; opensTurn: boolean; synthetic: boolean; images: number; documents: number; title: string; agentMode?: string }
  | { kind: "assistant"; op: "Reasoning" | "Say" | "Summary"; chars: number; model?: string; agentMode?: string; responseId?: string; title: string }
  | {
      kind: "tool_call";
      callId: string;
      toolName: string;
      argsChars: number;
      status?: string;
      title?: string;
      summary: string;
      serverName?: string;
      mcpToolId?: string;
      skill?: { name: string; uri?: string };
      policyDenial?: PolicyDenial;
      /** Tool ids ("server::tool") that this call loads. */
      loads?: string[];
      hash?: string;
      agentMode?: string;
    }
  | {
      kind: "tool_result";
      callId: string;
      chars: number;
      success: boolean;
      /** Lower-cased first 600 characters, for the failure phrase table. Not stored in blocks. */
      head: string;
      softFailure?: string;
      exitCode?: number;
      spillName?: string;
      durationMs?: number;
      images: number;
      hash?: string;
      agentMode?: string;
    }
  | { kind: "pending_interaction"; callId: string; interactionType: string }
  | { kind: "interaction_resolved"; callId: string; outcome?: string; selected?: string }
  | { kind: "context_usage"; usagePercentage: number }
  | { kind: "credit_split"; main: number; delegated: number; auxiliary: number }
  | { kind: "metadata"; key: string }
  | { kind: "turn_start"; executionId: string }
  | { kind: "turn_end"; stopReason?: string }
  | { kind: "session_event"; category?: string }
  | { kind: "usage_summary"; credits: number | null; requests: number; elapsedMs?: number; status?: string; breakdown?: Breakdown }
  | { kind: "steering_inclusion"; docs: SteeringDoc[] }
  | { kind: "hook"; name: string; status?: string; actionType?: string }
  | {
      kind: "session_start";
      contentChars: number;
      agentType?: string;
      steeringDocuments: SteeringDoc[];
      steeringFiles: AgentFile[];
      learningsChars: number;
      knowledgeChars: number;
    }
  | { kind: "tombstone"; tombstone: "summarization" | "checkpoint_revert" | string; effectiveFrom?: string; tokensBefore?: number }
  | { kind: "sub_agent_start"; subId: string; agent: string; chars: number; title: string }
  | { kind: "sub_agent_complete"; subId: string; status?: string; chars: number }
  | { kind: "unknown"; eventType: string; chars: number };

export type Event = EventBody & {
  pos: LinePos;
  /** Set for lines of a sub-execution file. */
  subExecutionId?: string;
  /** `_meta.kiro.agentSubtaskId`: the line belongs to an agent subtask. */
  subtaskId?: string;
  /** Required fields that were absent, as "<type>.<field>". */
  missing?: string[];
};


/** Result of decoding one line. */
export type Decoded = { ok: true; event: Event } | { ok: false; reason: "malformed" };

export interface SessionMeta {
  id: string;
  title: string;
  agent: string;
  model: string;
  effort: string;
  workspace: string;
  createdAt?: string;
  lastModifiedAt?: string;
  windowTokens?: number;
}
