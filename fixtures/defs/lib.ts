// Helpers for readable fixture definitions. Every value is invented.
// The generator (scripts/gen-fixtures.ts) turns a FixtureDef into a session folder.

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

/** A line is an envelope object, or a raw string written as is (for malformed and partial lines). */
export type Line = { id: string; timestamp: string; payload: Record<string, Json> } | { raw: string };

export interface FixtureDef {
  name: string;
  workspaceHash: string;
  sessionId: string;
  sessionJson: Record<string, Json>;
  lines: Line[];
  children?: Record<string, Line[]>;
  toolOutputs?: Record<string, string>;
  /** Text appended after the last line with no newline: a partial write. */
  trailingFragment?: string;
  /** Secrets planted in this fixture, for the redaction tests. */
  secrets?: { kind: string; value: string }[];
  notes: string;
}

/** Deterministic invented text of exactly n UTF-16 code units. */
export function text(n: number, seed = 1): string {
  const words = [
    "window", "budget", "lantern", "orchard", "copper", "meadow", "signal", "harbor",
    "pebble", "summit", "ribbon", "canvas", "timber", "falcon", "marble", "violet",
    "drift", "anchor", "quartz", "ember", "glacier", "thistle", "willow", "cobalt",
  ];
  let out = "";
  let i = seed * 7;
  while (out.length < n) {
    out += (out ? " " : "") + words[i % words.length];
    i = (i * 31 + 17) % 9973;
  }
  return out.slice(0, n);
}

export class Clock {
  private t: number;
  constructor(iso: string) {
    this.t = Date.parse(iso);
  }
  /** Advance by ms and return the ISO timestamp. */
  next(ms = 1000): string {
    this.t += ms;
    return new Date(this.t).toISOString();
  }
  now(): string {
    return new Date(this.t).toISOString();
  }
}

export function line(id: string, timestamp: string, payload: Record<string, Json>): Line {
  return { id, timestamp, payload };
}

export function sessionJson(o: {
  id: string;
  title: string;
  agent: string;
  model: string;
  effort: string;
  workspace: string;
  createdAt: string;
  lastModifiedAt: string;
  windowTokens?: number;
}): Record<string, Json> {
  return {
    id: o.id,
    title: o.title,
    agentMode: o.agent,
    modelId: o.model,
    effortLevel: o.effort,
    workspacePaths: [o.workspace],
    createdAt: o.createdAt,
    lastModifiedAt: o.lastModifiedAt,
    status: "idle",
    disableAutoCompaction: false,
    memoryConfig: { mode: "read_write", reflection: false },
    skillCatalogueContextWindow: { modelId: o.model, tokens: o.windowTokens ?? 1_000_000 },
    settings: { toolSearch: { enabled: true, minPct: 5, minTokens: 2000, neverDefer: [] } },
    _meta: { kiro: { modeId: o.agent, customAgents: [] } },
  };
}

export interface BreakdownInput {
  sizeTokens: number;
  usagePercentage: number;
  kiroInstructions: number;
  toolSpecs: number;
  mcpTools: number;
  agentsIndex?: [number, number];
  skillsIndex: [number, number];
  powersIndex?: number;
  steering: number;
  skills: number;
  memory: [number, number, number]; // chars, knowledgeChars, learningsChars
  workspace: [number, number, number, number]; // environment, fileTree, openFiles, repositories
  attachedFiles: number;
  history: [number, number, number, number, number]; // user, assistant, thinking, inbound, compactionSummary
  toolIO: [number, number]; // input, output
  other: number;
  compacted?: boolean;
  modelCalls?: number;
  images?: number;
}

/** Build a contextBreakdown with the invariants kiro-cli 3.14 keeps (sums and percents). */
export function breakdown(b: BreakdownInput): Record<string, Json> {
  const hist = b.history.reduce((a, x) => a + x, 0);
  const ws = b.workspace.reduce((a, x) => a + x, 0);
  const tio = b.toolIO[0] + b.toolIO[1];
  const chars: Record<string, number> = {
    kiroInstructions: b.kiroInstructions,
    toolSpecs: b.toolSpecs,
    mcpTools: b.mcpTools,
    agentsIndex: b.agentsIndex?.[0] ?? 0,
    skillsIndex: b.skillsIndex[0],
    powersIndex: b.powersIndex ?? 0,
    steering: b.steering,
    skills: b.skills,
    memory: b.memory[0],
    workspace: ws,
    attachedFiles: b.attachedFiles,
    history: hist,
    toolIO: tio,
    other: b.other,
  };
  const total = Object.values(chars).reduce((a, x) => a + x, 0);
  const pct = (c: number) => (total ? Math.round((c / total) * 1000) / 10 : 0);
  const cats: Record<string, Json> = {
    kiroInstructions: { chars: chars.kiroInstructions!, percent: pct(chars.kiroInstructions!) },
    toolSpecs: { chars: chars.toolSpecs!, percent: pct(chars.toolSpecs!) },
    mcpTools: { chars: chars.mcpTools!, percent: pct(chars.mcpTools!) },
    agentsIndex: { chars: chars.agentsIndex!, count: b.agentsIndex?.[1] ?? 0, percent: pct(chars.agentsIndex!) },
    skillsIndex: { chars: chars.skillsIndex!, count: b.skillsIndex[1], percent: pct(chars.skillsIndex!) },
    powersIndex: { chars: chars.powersIndex!, count: 0, percent: pct(chars.powersIndex!) },
    steering: { chars: chars.steering!, percent: pct(chars.steering!) },
    skills: { chars: chars.skills!, percent: pct(chars.skills!) },
    memory: { chars: b.memory[0], knowledgeChars: b.memory[1], learningsChars: b.memory[2], percent: pct(b.memory[0]) },
    workspace: {
      chars: ws,
      environmentChars: b.workspace[0],
      fileTreeChars: b.workspace[1],
      openFilesChars: b.workspace[2],
      repositoriesChars: b.workspace[3],
      percent: pct(ws),
    },
    attachedFiles: { chars: b.attachedFiles, percent: pct(b.attachedFiles) },
    history: {
      chars: hist,
      userChars: b.history[0],
      assistantChars: b.history[1],
      thinkingChars: b.history[2],
      inboundMessageChars: b.history[3],
      compactionSummaryChars: b.history[4],
      percent: pct(hist),
    },
    toolIO: { chars: tio, inputChars: b.toolIO[0], outputChars: b.toolIO[1], percent: pct(tio) },
    other: { chars: b.other, percent: pct(b.other) },
  };
  const out: Record<string, Json> = {
    schema: 1,
    totalChars: total,
    modelCalls: b.modelCalls ?? 1,
    window: { sizeTokens: b.sizeTokens, usagePercentage: b.usagePercentage },
    media: { images: b.images ?? 0, imageBytes: (b.images ?? 0) * 20480, documents: 0, documentBytes: 0 },
    categories: cats,
  };
  if (b.compacted) out.compacted = true;
  return out;
}

export function sessionContext(model: string): string {
  return `<session_context>\nOnly the last <session_context> block is current.\nThe current model is ${model}.\n</session_context>`;
}

export interface ToolOpts {
  status?: string;
  kind?: string;
  title?: string;
  serverName?: string;
  disclosedContext?: Record<string, Json>;
  policyDenial?: Record<string, Json>;
}

/** Builds the lines of one trace file in order, with a clock and the current turn ids. */
export class Trace {
  readonly lines: Line[] = [];
  exec = "";
  agent: string;
  model: string;
  sub?: string;
  private n = 0;
  constructor(
    readonly clock: Clock,
    opts: { agent: string; model: string; sub?: string; exec?: string },
  ) {
    this.agent = opts.agent;
    this.model = opts.model;
    if (opts.sub) this.sub = opts.sub;
    if (opts.exec) this.exec = opts.exec;
  }

  private id(prefix: string): string {
    this.n += 1;
    return `${prefix}-${String(this.n).padStart(3, "0")}`;
  }

  private base(extra: Record<string, Json> = {}): Record<string, Json> {
    const p: Record<string, Json> = { ...extra };
    if (this.exec) p.executionId = this.exec;
    if (this.sub) p.subExecutionId = this.sub;
    return p;
  }

  private kiro(extra: Record<string, Json> = {}): Record<string, Json> {
    return { _meta: { kiro: { agentMode: this.agent, ...extra } } };
  }

  push(id: string, payload: Record<string, Json>, ms = 1000): this {
    this.lines.push(line(id, this.clock.next(ms), payload));
    return this;
  }

  raw(s: string): this {
    this.lines.push({ raw: s });
    return this;
  }

  agentNote(content: string): this {
    return this.push(`context_snapshot_${this.lines.length}`, { type: "agent_note", content });
  }

  user(content: string, opts: { source?: string; synthetic?: string; images?: number; tag?: string } = {}): this {
    const meta: Record<string, Json> = {};
    if (opts.tag) meta.userMessageTag = opts.tag;
    if (opts.synthetic) meta.syntheticUserMessageReason = opts.synthetic;
    const p: Record<string, Json> = {
      type: "user",
      content,
      documents: [],
      images: Array.from({ length: opts.images ?? 0 }, () => ({ kind: "ref", mediaType: "image/png", name: "screen.png" })),
      _meta: { kiro: meta },
    };
    if (opts.source) p.source = opts.source;
    return this.push(this.id("user"), this.base(p));
  }

  turnStart(exec: string, tag = "prompt"): this {
    this.exec = exec;
    return this.push(`${exec}-turn-start`, { type: "turn_start", executionId: exec, turnId: exec, boundarySource: "observed", userMessageTag: tag });
  }

  steering(documents: Json[]): this {
    return this.push(this.id("steer"), this.base({ type: "steering_inclusion", documents }));
  }

  assistant(op: "Reasoning" | "Say" | "Summary", content: string, opts: { model?: string; agent?: string; response?: string } = {}): this {
    if (opts.model) this.model = opts.model;
    if (opts.agent) this.agent = opts.agent;
    const p: Record<string, Json> = {
      type: "assistant",
      operationType: op,
      content,
      reasoningModelId: `qdev::${this.model}`,
      responseMessageId: opts.response ?? `resp-${this.lines.length}`,
      ...this.kiro(),
    };
    if (op === "Reasoning") p.reasoningSignature = "sig-invented";
    return this.push(this.id(op === "Summary" ? "summary" : "asst"), this.base(p));
  }

  call(callId: string, toolName: string, args: Json, o: ToolOpts = {}): this {
    const k: Record<string, Json> = {};
    if (o.serverName) k.serverName = o.serverName;
    if (o.disclosedContext) k.disclosedContext = o.disclosedContext;
    if (o.policyDenial) k.policyDenial = o.policyDenial;
    const p: Record<string, Json> = {
      type: "tool_call",
      toolCallId: callId,
      toolName,
      args,
      status: o.status ?? "completed",
      kind: o.kind ?? "other",
      ...this.kiro(k),
    };
    if (o.title) p.title = o.title;
    return this.push(`${callId}-call`, this.base(p), 200);
  }

  result(callId: string, content: Json, o: { success?: boolean; durationMs?: number; ms?: number } = {}): this {
    const p: Record<string, Json> = {
      type: "tool_result",
      toolCallId: callId,
      content,
      success: o.success ?? true,
      status: (o.success ?? true) ? "completed" : "failed",
      ...this.kiro(),
    };
    if (o.durationMs !== undefined) p.durationMs = o.durationMs;
    return this.push(`${callId}-result`, this.base(p), o.ms ?? 300);
  }

  pending(callId: string, question: string, id?: string): this {
    return this.push(id ?? `${callId}-approval`, this.base({
      type: "pending_interaction",
      interactionType: "tool_approval",
      toolCallId: callId,
      question,
      options: [{ optionId: "accept", name: "Allow" }, { optionId: "reject", name: "Deny" }],
    }), 100);
  }

  resolved(callId: string, selected: string, waitMs: number, id?: string): this {
    return this.push(id ?? `${callId}-approval`, this.base({
      type: "interaction_resolved",
      toolCallId: callId,
      outcome: "selected",
      selectedOption: selected,
    }), waitMs);
  }

  usage(pct: number): this {
    return this.push(this.id("ctx"), { type: "session_metadata", key: "contextUsage", value: { usagePercentage: pct } }, 50);
  }

  credits(main: number, delegated: number, auxiliary: number): this {
    return this.push(this.id("credit"), { type: "session_metadata", key: "creditSplit", value: { main, delegated, auxiliary } }, 50);
  }

  meta(key: string, value: Json): this {
    return this.push(this.id("meta"), { type: "session_metadata", key, value }, 50);
  }

  summary(o: { credits?: number[]; requests: number; elapsedMs: number; status?: string; breakdown?: Record<string, Json> }): this {
    const p: Record<string, Json> = {
      type: "usage_summary",
      executionId: this.exec,
      status: o.status ?? "success",
      elapsedTime: o.elapsedMs,
      requestIds: Array.from({ length: o.requests }, (_, i) => `req-${this.exec.slice(0, 8)}-${i + 1}`),
      promptTurnSummaries: (o.credits ?? []).map((usage) => ({ unit: "credit", usage })),
    };
    if (o.breakdown) p.contextBreakdown = o.breakdown;
    return this.push(`${this.exec}-usage`, p, 50);
  }

  turnEnd(stopReason = "end_turn"): this {
    this.push(`${this.exec}-pause`, { type: "session_event", category: "session_pause", context: { status: "paused" }, executionId: this.exec }, 10);
    return this.push(`${this.exec}-turn-end`, { type: "turn_end", executionId: this.exec, stopReason }, 10);
  }

  sessionStart(o: {
    content: string;
    agentType: string;
    steeringDocuments: Json[];
    steeringFiles: { name: string; uri: string; chars: number }[];
    learningsChars: number;
    knowledgeChars: number;
  }): this {
    return this.push(this.id("session-start"), {
      type: "session_start",
      content: o.content,
      agentType: o.agentType,
      agentPromptHash: "hash-invented-0001",
      steeringDocuments: o.steeringDocuments,
      composition: {
        contentChars: o.content.length,
        knowledgeChars: o.knowledgeChars,
        learningsChars: o.learningsChars,
        steeringFiles: o.steeringFiles.map((f) => ({ ...f, kind: "agentResource" })),
      },
    }, 20);
  }

  tombstone(kind: "summarization" | "checkpoint_revert", effectiveFromMessageId: string, metadata: Record<string, Json>): this {
    return this.push(this.id(`tombstone_${kind}`), { type: "tombstone", kind, effectiveFromMessageId, metadata });
  }

  subStart(sub: string, agentName: string, prompt: string): this {
    return this.push(`invoke_${sub.slice(0, 8)}-sub-agent-start`, {
      type: "sub_agent_start",
      parentExecutionId: this.exec,
      executionId: this.exec,
      subSessionId: sub,
      subAgentName: agentName,
      prompt,
      explanation: "delegate",
    });
  }

  subComplete(sub: string, status: string, response: string | null, errorMessage?: string): this {
    const p: Record<string, Json> = { type: "sub_agent_complete", parentExecutionId: this.exec, executionId: this.exec, subSessionId: sub, status };
    if (response !== null) p.response = response;
    if (errorMessage) p.errorMessage = errorMessage;
    return this.push(`invoke_${sub.slice(0, 8)}-sub-agent-complete`, p, 4000);
  }

  hook(name: string, status = "completed"): this {
    return this.push(this.id("hook"), this.base({ type: "ContextualHookInvoked", hookId: `${name}#1`, name, hookActionType: "runCommand", status }), 100);
  }

  /** The id of the most recent line with an envelope. */
  lastId(): string {
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i]!;
      if ("id" in l) return l.id;
    }
    return "";
  }
}

/** A steering document as session_start and steering_inclusion record it. */
export function doc(id: string, displayName: string, scope: "global" | "workspace", content: string): Json {
  return { id, displayName, scope, content };
}

/** Agent prompt text sized so that the R-4 formula yields `instructions` characters. */
export function agentPromptFor(instructions: number, files: { chars: number }[], learnings: number, knowledge: number, agentNote: string, seed = 3): string {
  const len = instructions + files.reduce((a, f) => a + f.chars, 0) + learnings + knowledge - agentNote.length;
  return text(len, seed);
}
