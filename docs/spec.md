# kirocli-context-viewer: specification

Status: draft 1, 2026-12-23. Inputs: `docs/context-viewer-design.md` (requirements), `context/kirocli-sessions-traces.md` (store facts), `context/verification-engineering.md`.

## 1. Purpose

Show, live, what fills the context window of a running Kiro CLI session and how much each part costs. The first user is an engineer who must find why an agent spends 17 to 20 percent of its window before the first prompt, and what grows the window during a task.

## 2. Scope

In scope:

- Kiro CLI V3 sessions stored under `~/.kiro/sessions/` on the same host, kiro-cli 3.14.x.
- Running sessions (live tail) and finished sessions (replay from the same files).
- Sub-agent runs stored in `sub-executions/`.
- Credits, model, effort and request counts for the session, each turn and each sub-agent run where the disk records them.

Out of scope for version 1:

- The legacy store `~/.kiro/sessions/cli/`. The parser keeps a seam for a second adapter.
- ACP, network calls, cloud sessions, any data source other than local files.
- Changing a session, an agent or any file under `~/.kiro/`.
- Fleet aggregation across hosts and long-term storage of metrics.
- Full-text search inside block content.

## 3. Constraints

- C-1: The tool reads only local files. It never writes under `~/.kiro/`.
- C-2: The tool never contacts a network host. The server binds to loopback.
- C-3: Session content stays in memory. The tool writes no cache, no export and no log line that holds content.
- C-4: TypeScript, strict mode, Node 22 or later. No runtime dependency in the server and core beyond the Node standard library.
- C-5: The store format is undocumented. All knowledge of it lives in one adapter module. An unknown event becomes a visible `unknown` block and is never dropped.

## 4. Terms

| Term | Meaning |
|---|---|
| Window | The model context window of one session. Its size is `contextBreakdown.window.sizeTokens` |
| Block | One unit that occupies the window: one steering file, one user prompt, one tool result, one category remainder |
| Block type | The class of a block, defined in the manifest |
| Group | A set of block types shown together: Always-on, On-demand, Conversation, Tool I/O, Other |
| Anchor | A number that kiro-cli wrote: a `contextUsage` percentage or a `contextBreakdown` |
| Ledger | The ordered list of blocks that the viewer builds from events |
| Evicted | A block that left the window through compaction or revert |
| Provenance | How a number was obtained: `reported`, `derived` or `estimated` |

## 5. Deviations from the stated requirements

The disk does not hold everything the requirements assume. Each deviation is explicit in the UI.

| Requirement | Fact | Specified behavior |
|---|---|---|
| "Token counts match the actual tokenizer output, not a heuristic" | The V3 store holds no token counts. No local tokenizer exists for the models in use | Total used tokens are `derived` from kiro-cli's own figures: `usagePercentage / 100 * sizeTokens`. Per-block tokens are `estimated` by apportioning that total by characters. Every number shows its provenance. A `TokenEstimator` interface allows a true tokenizer per model later |
| Show `cache_hits` | No cache data exists on disk | The manifest reserves the type. The UI states "not recorded by kiro-cli" |
| "Updates within 200 ms of each conversation event" | Events reach disk as whole lines when each message, call or result completes. There is no token stream | The budget runs from the file append to the painted update |
| Per-request composition | The breakdown is written once per turn. Per request only the percentage exists | Between breakdowns the viewer estimates new blocks and rescales them to each new percentage |

## 6. Block model

### 6.1 Block record

```ts
interface Block {
  id: string;                 // "<fileKey>:<byteOffset>" for event blocks, "<category>:<name>" for always-on blocks
  type: BlockTypeId;          // from the manifest
  group: GroupId;
  category: CategoryId;       // the breakdown category it counts in
  title: string;              // short label, never raw content beyond 120 characters
  chars: number;              // characters that count toward the window
  tokens: number;             // see section 7
  pctOfWindow: number;        // tokens / window.sizeTokens * 100
  pctOfUsed: number;          // tokens / usedTokens * 100
  provenance: { chars: Provenance; tokens: Provenance };
  status?: "ok" | "failed" | "denied" | "cancelled" | "missing" | "pending";
  turnIndex?: number;         // absent for always-on blocks
  requestIndex?: number;
  request?: number;           // session-wide request number, 0 for startup
  timestamp?: string;
  inWindow: boolean;          // false when evicted
  evictedAt?: number;         // the first request without the block
  scope: "main" | { subExecutionId: string; agent: string };
  ref?: { file: FileKey; byteOffset: number; byteLength: number };  // where the content is, for drill-down
  call?: { id: string; tool: string; server?: string; target: string; reason?: string; loads?: string[]; skill?: string; limited?: true };  // the same on a call and its result
  hash?: string;              // keyed content hash: equal hashes, equal content
  parts?: { name: string; chars: number; server?: string }[];  // sections of a skill, or tools of a loaded schema
  meta: Record<string, string | number | boolean>;  // tool name, MCP server, skill name, model, uri, scope
}
```

The server holds block records and file references. It does not hold block content. Drill-down reads the line from disk on request.

### 6.2 Built-in block types

| Type id | Group | Source | Size source |
|---|---|---|---|
| `system.instructions` | Always-on | `contextBreakdown.kiroInstructions`, `session_start.content` | Reported |
| `tools.builtin_specs` | Always-on | `contextBreakdown.toolSpecs` | Reported, category total only |
| `tools.mcp_specs` | Always-on | `contextBreakdown.mcpTools` | Reported, category total only |
| `index.skills` | Always-on | `contextBreakdown.skillsIndex` | Reported, with `count` |
| `index.agents` | Always-on | `contextBreakdown.agentsIndex` | Reported, with `count` |
| `index.powers` | Always-on | `contextBreakdown.powersIndex` | Reported |
| `steering.global` | Always-on | `session_start.steeringDocuments[]` with `scope: global`, `steering_inclusion` | Reported per file |
| `steering.workspace` | Always-on | Same, `scope: workspace` | Reported per file |
| `resource.agent_file` | Always-on | `session_start.composition.steeringFiles[]` | Reported per file |
| `memory` | Always-on | `contextBreakdown.memory`, `composition.learningsChars`, `knowledgeChars` | Reported |
| `workspace` | Always-on | `contextBreakdown.workspace` and its four sub-fields | Reported |
| `attached_file` | On-demand | `contextBreakdown.attachedFiles` | Reported |
| `skill.body` | On-demand | `tool_result` of `disclose_context` | Reported per load |
| `tools.loaded_specs` | On-demand | `tool_result` of `tool_load` | Reported per load |
| `user.prompt` | Conversation | `user` | Counted |
| `user.synthetic` | Conversation | `user` with `source: steer` or a synthetic reason | Counted |
| `assistant.response` | Conversation | `assistant` with `Say` | Counted |
| `assistant.reasoning` | Conversation | `assistant` with `Reasoning` | Counted |
| `compaction.summary` | Conversation | `assistant` with `Summary` | Counted |
| `tool.call` | Tool I/O | `tool_call.args` | Counted |
| `tool.result` | Tool I/O | `tool_result.content` | Counted |
| `subagent.exchange` | Tool I/O | `sub_agent_start.prompt`, `sub_agent_complete.response` | Counted |
| `media` | Other | `contextBreakdown.media`, `user.images[]` | Reported |
| `hook` | Other | `ContextualHookInvoked` | Not sized on disk, shown with 0 characters and a note |
| `cache` | Other | Reserved | Not recorded |
| `unattributed` | Each group | Category total minus the blocks found | Derived |
| `unknown` | Other | Any event type the adapter does not know | Counted |

"Global context" in the requirements maps to `steering.global`, `index.skills` and `memory`. "Project context" maps to `steering.workspace` and `workspace`.

### 6.3 Manifest

The block types live in a JSON manifest, not in code. A built-in manifest ships with the tool. A user manifest at `~/.config/kirocli-context-viewer/block-types.json` merges over it by `id`.

```json
{
  "schema": 1,
  "types": [
    {
      "id": "tool.result.shell",
      "group": "tool-io",
      "category": "toolIO",
      "label": "Shell output",
      "icon": "terminal",
      "color": "#0f766e",
      "match": { "event": "tool_result", "where": { "tool": "execute_bash" } }
    }
  ]
}
```

Rules: first match wins in file order after the merge. A manifest that fails validation is rejected with the reason and the built-in manifest stays active. The server reloads a changed user manifest without a restart. A new type needs no code change when it uses the existing `match` keys. The `where` keys are the flat fields of the event view that `src/core/manifest/builtin.ts` lists for each event, for example `tool`, `toolName`, `server`, `skillLoad` and `success` for `tool_result`. A key that the event view does not have never matches. `aspect` names the harness part that the UI counts the type in (`System prompt`, `Tool schemas`, `Skills`, `Steering`, `Files`, `Conversation`, `Tool calls`, `Tool output`, `Sub-agents` or `Other`); without it, the category decides. A type has no `charsFrom` or `titleFrom` key: the size of a block is always the character count of its content (ledger contract section 2), and the ledger makes each title from the event. A manifest with one of these keys is rejected.

## 7. Attribution rules

The ledger is the viewer's estimate. Anchors are kiro-cli's own numbers. The viewer always snaps to the anchors.

**R-1 Used tokens.** `usedTokens = usagePercentage / 100 * sizeTokens`, from the latest `contextUsage`. Provenance: `derived`. Window size comes from the latest breakdown. Before the first breakdown it comes from `session.json.skillCatalogueContextWindow.tokens`, then from a per-model table in the manifest. The size is `reported` when Kiro CLI wrote it, `derived` when it comes from the manifest table, and `estimated` for the 1,000,000 default.

**R-2 Category tokens at a breakdown.** `categoryTokens = category.chars / totalChars * usedTokens`. Provenance: `derived`.

**R-3 Block tokens inside a category.** `blockTokens = block.chars / category.chars * categoryTokens`. Provenance: `estimated`. When the blocks found in a category sum to less than `category.chars`, one `unattributed` block holds the remainder. When they sum to more, the blocks scale down in proportion and the stream flags the category as over-counted.

**R-4 Always-on split.** At `session_start`, split `steering` into one block per steering document and per agent file resource. Compute `system.instructions` as `len(content) - sum(steeringFiles.chars) - learningsChars - knowledgeChars + len(agent_note.content)`. These formulas are verified against 61 sessions in `context/kirocli-sessions-traces.md`, section 8.3.

**R-5 Between breakdowns.** A new event adds a block with `estimated` tokens: `chars / ratio`, where `ratio` is `totalChars / usedTokens` from the last breakdown, or 2.6 before the first. When a new `contextUsage` arrives, compute `dynamicTokens = usedTokens - alwaysOnTokens` and rescale the estimated blocks of the current turn so the ledger total equals `usedTokens`.

**R-6 Before the first anchor.** During the first turn there is no breakdown and no `session_start`. Show one `unattributed` Always-on block equal to `usedTokens` minus the estimated conversation blocks, once the first `contextUsage` arrives. If an earlier session on the host has the same `agentMode` and workspace, the route `/preview` offers its always-on split with provenance `estimated`. The page does not show it (D-136).

**R-7 What counts.** A `tool.result` counts its inline `content` only. The spill file under `tool-outputs/` is not in the window; the drill-down links to it. A `tool.call` counts the serialized `args`. Image and document payloads count through `media`, not through characters.

**R-8 Compaction.** On `tombstone{kind: summarization}`, mark every Conversation and Tool I/O block before `effectiveFromMessageId` as evicted and start a new epoch. Treat a `contextUsage` of exactly 20 that follows a tombstone as unknown until the next value. On `tombstone{kind: checkpoint_revert}`, mark the reverted range as evicted.

**R-9 Sub-agents.** Each sub-agent run has its own ledger, built from its child file. The disk holds no anchor for a child, so the child view has no percentage of window gauge. Child characters are counted from the child file (`derived`), and child tokens are `estimated`. The run summary takes the weakest tag of its rows (D-94). The parent window counts only `subagent.exchange`.

**R-10 Invariants.** At every anchor: the in-window `pctOfWindow` values sum to `usagePercentage` within 0.1; the category sums equal the reported category values; no block has negative size.

**R-11 Reconciliation.** At every breakdown the viewer records, per category, its own counted characters and the reported characters. The difference is shown as the reconciliation residual. It is the viewer's built-in accuracy check.

## 8. Credits and model

| Item | Rule |
|---|---|
| Session credits, live | Latest `creditSplit`: `main`, `delegated`, `auxiliary` and their sum |
| Turn credits | `usage_summary.promptTurnSummaries[].usage`. An empty list shows "unknown" |
| Request credits | The rise of `creditSplit.main` between two model requests (derived). kiro-cli writes a cumulative `creditSplit` right before each `contextUsage`. A request with no `creditSplit` before it shows "unknown" |
| Sub-agent credits | `creditSplit.delegated` as one session total. The UI states that no per-child value exists |
| Session model | `session.json.modelId` and `effortLevel` |
| Response model | `assistant.reasoningModelId` with `qdev::` removed |
| Sub-agent model | `reasoningModelId` in the child file |
| Model or agent switch | Detected by a change in `reasoningModelId` or `_meta.kiro.agentMode`, kept as a marker in the stream. The inspector shows the model of each turn |
| Requests | `usage_summary.requestIds.length` per turn, running count from `contextUsage` lines |

## 9. Functional requirements

| Id | Requirement |
|---|---|
| FR-1 | List sessions on the host, the session launched last first (D-62), with agent, model, workspace, last activity, context percentage and credits |
| FR-2 | Follow one session live. New events appear without a reload |
| FR-3 | Show five figures: context used, biggest jump, loaded but never used, failed or denied calls, and credits. Each opens what it counts |
| FR-4 | Color and filter by harness part, ten parts with a label each. Show each block type with a text label |
| FR-5 | List the blocks in the window with turn, request, title, type, status, tokens, share of the used window and characters: the 15 largest first, then all. Sort by a column, group by turn or by part |
| FR-6 | Narrow the page to a harness part, a turn or a turn × part cell, from the chart, the turns or the breakdown. One button clears every filter and the replay |
| FR-7 | Show where the used window goes in three columns: harness part, block and what is inside the block, with the height in tokens |
| FR-8 | Inspect a block, a request, a turn, a part, a cell, a figure or a sub-agent run in a panel over the page. A block shows its size, why it is there, how to fix it, the call or the result that belongs to it, and its content. A long output shows its start, its heaviest part and its end. The address keeps the open item |
| FR-9 | Render JSON content with syntax highlighting, collapsible nodes and wrapping at 120 characters |
| FR-10 | Show the turns as a cumulative waterfall, or as a table by harness part. A turn opens in place and lists its requests, with each tool result under its call, its status and what loaded: skills, tools, sub-agents and compactions |
| FR-11 | Show what loaded before the first prompt as the first row of the turns, with every always-on component and its size |
| FR-12 | Show credits, model, effort and request count for the session and each turn, and the model for each sub-agent run |
| FR-13 | Show one chart over the requests: the share of the window used, the tokens that each request added by harness part, and marks for skills, loaded tools, sub-agents, files, compactions, failed and denied calls. A replay or a slider shows the whole page as of an earlier request |
| FR-14 | Show each sub-agent run as its own ledger, linked from the parent block |
| FR-15 | Show evicted blocks on request, visually distinct from in-window blocks |
| FR-16 | Provide `kcv doctor`: a read-only check of the local store that reports schema drift without printing content |
| FR-17 | Findings, in a card "What to fix": large outputs without a limit, schemas and tools never called, large skill sections, failed and denied calls, and skills never loaded, each with a fix (D-133) |

## 10. Non-functional requirements

| Id | Requirement | Measure |
|---|---|---|
| NFR-P1 | The view updates within 200 ms of a file append | p95 over 200 appends in the integration bench |
| NFR-P2 | The inspector renders within 100 ms for a block up to 256 KB (130 ms on the GitHub Actions runner, 500 ms on its macOS runner) | p95 over 30 opens in the browser bench |
| NFR-P3 | No main-thread task over 1 s with a window near its limit | Long-task observer in the browser bench, 10,000 blocks at 95 percent |
| NFR-P4 | A 50 MB session file loads in 3 s or less with a visible progress state | Load bench |
| NFR-S1 | Filter and drill-down stay within 100 ms at 10,000 and 50,000 blocks (a filter: 500 ms on the GitHub Actions macOS runner) | Browser bench |
| NFR-S2 | Percentages are accurate to 0.1 for any window size | Property test on R-10 |
| NFR-U1 | Each harness part differs by color and has a label. A status has a shape and a word | Rendered check |
| NFR-U2 | JSON view: highlighting, collapse, wrap at 120 | Component tests |
| NFR-U3 | Blocks table: the 15 largest by default, all on request | End-to-end test |
| NFR-R1 | Every block count shows its provenance: an estimate starts with "~", a mark in the table and the inspector, the word in a tooltip and for screen readers, and one legend in the footer. Anchored totals equal kiro-cli's figures | Unit tests on R-1 to R-3, UI check |
| NFR-R2 | A "stale" indicator appears when the stream is silent for more than 2 s | End-to-end test that stops the server |
| NFR-R3 | A malformed line, an unknown event or a missing field never stops the view | Drift fixture tests |
| NFR-SEC1 | Loopback bind only. `Host`, `Sec-Fetch-Site` and CSP guards as in the Python viewer | Server tests |
| NFR-SEC2 | No content written to disk or logs. No write under `~/.kiro/` | File-system audit test |
| NFR-SEC3 | Secrets are redacted by default. Reveal is an explicit action per block, not persisted | Redaction tests |
| NFR-SEC4 | No request value becomes a file path | Traversal tests |
| NFR-M1 | A new block type needs only a manifest change | Test that adds a type from a user manifest |
| NFR-M2 | The token estimator is swappable per model without a UI change | Test with a stub estimator |

Session idle and stream stale are different states. Idle means the stream is healthy and the session wrote nothing. Stale means the heartbeat stopped.

## 11. Interfaces

### 11.1 Command line

```text
kcv [serve] [--port 4680] [--kiro-home ~/.kiro] [--session <id>] [--open]
kcv doctor [--kiro-home ~/.kiro] [--limit 150] [--json]
kcv --help | --version
```

`serve` prints the URL and the bound address. There is no flag that binds another address. Remote viewing uses an SSH local port forward.

### 11.2 HTTP

| Route | Response |
|---|---|
| `GET /api/sessions` | Session headers: id, title, agent, model, effort, workspace, live state, last activity, context percentage, credits |
| `GET /api/sessions/:id/stream` | Server-sent events. `progress` while the first load runs, `snapshot` once, then `delta` batches, `heartbeat` every 500 ms. Resumes with `Last-Event-ID` |
| `GET /api/sessions/:id/blocks/:blockId` | Block content, redacted, with `contentType` of `json`, `markdown` or `text` |
| `GET /api/sessions/:id/blocks/:blockId?reveal=1` | Unredacted content. Requires the header `X-KCV-Reveal: 1` on a same-origin request |
| `GET /api/sessions/:id/blocks/:blockId?lines=start` | The first look at a long text: its first lines, the start of its heaviest section and its last lines, in `parts`. `?lines=<from>-<to>` returns that range. The whole text is redacted before the cut. A text or markdown answer always has `lineCount` and `sections` |
| `GET /api/sessions/:id/components` | The components of the session: steering files, skills, hooks, MCP servers, system instructions, category totals and unattributed tokens, each with an id, a kind, its blocks, its loads and its tokens |
| `GET /api/sessions/:id/components/:componentId` | One component: its content once (redacted; `?reveal=1` as for a block), every load, and what its kind adds: the tools of an MCP server with spec size and calls, the runs of a hook, or reported against found tokens per category |
| `GET /api/sessions/:id/sub/:subExecutionId/stream` | Same stream shape for one sub-agent run |
| `GET /api/sessions/:id/preview` | The always-on split of the newest earlier session with the same agent and workspace (rule R-6). Every value is estimated |
| `GET /api/sessions/:id/spill/:name` | A spilled tool output from the `tool-outputs/` folder of the session, redacted, at most 4 MB. `?reveal=1` and `?lines=` work as for a block |
| `GET /api/manifest` | The merged manifest and the reason when the user manifest is rejected: `{version, manifest, userError?, viewerVersion, checkedKiroCli}` |
| `GET /healthz` | `{ok: true}` |

Session and sub-execution ids are matched against the directory listing. Block ids are looked up in the in-memory ledger.

### 11.3 Stream payloads

```ts
type Snapshot = {
  session: SessionHeader; window: WindowState; blocks: Block[]; turns: TurnSummary[]; credits: Credits | null;
  markers: Marker[]; usage: UsagePoint[]; activity: ActivityItem[]; subLedgers: SubLedgerSummary[];
  diagnostics: Diagnostics; startup: StartupSnapshot | null; consumers: ConsumerTotals; manifestVersion: string; seq: number;
};
type Delta = {
  seq: number; session?: HeaderMeta;  // title, agent, model, effort and workspace, when one of them changed
  added: Block[]; updated: (Partial<Block> & { id: string })[]; evicted: string[]; removed: string[];
  window?: WindowState; turns?: TurnSummary[]; credits?: Credits | null; activity?: ActivityItem[];
  markers?: Marker[]; usage?: UsagePoint[]; subLedgers?: SubLedgerSummary[]; diagnostics?: Diagnostics;
  startup?: StartupSnapshot | null; consumers?: ConsumerTotals;
};
type WindowState = {
  sizeTokens: number; sizeProvenance: Provenance; usedTokens: number; usagePercentage: number; usageKnown: boolean;
  usedProvenance: Provenance; anchorAgeMs: number; epoch: number; hasBreakdown: boolean;
  groups: Record<GroupId, number>;  // tokens per group; each UsagePoint has the same field for its request, with request, used and byType
  categories: CategoryState[]; residuals: Residual[]; media?: MediaState;
};
type TurnSummary = {
  index: number; prompt: string; turnId?: string; startedAt?: string; endedAt?: string; stopReason?: string; status?: string;
  credits: number | null; requests: number; requestsProvenance: Provenance; elapsedMs?: number; model: string;
  agent: string; approvalWaitMs: number; contextPct: number | null; tools: ToolCounts; live: boolean;
};
```

### 11.4 Module boundaries

```text
src/core/store      discovery, liveness, file keys            (pure functions over a file-system port)
src/core/tail       byte-offset tailer, line framing
src/core/adapter    kiro-cli 3.x envelope and event decoding  (the only module that knows field names)
src/core/manifest   load, validate, merge, match
src/core/ledger     reducer: events to blocks, anchors, epochs, credits, turns
src/core/tokens     TokenEstimator interface and the calibrated estimator
src/core/redact     secret detection and masking
src/server          HTTP, SSE, guards, content reads
src/web             the UI
src/cli             argument parsing, doctor
```

`src/core` has no dependency on Node HTTP or on the DOM. The reducer `reduce(state, event)` updates the state in place and returns it (D-28). `view(state)` is a pure function of that state.

## 12. Redaction

Applied on the server before content leaves it. Masked by default:

- Values of JSON keys that match `token|secret|password|passwd|api[_-]?key|authorization|cookie|credential|private[_-]?key|session[_-]?id` (case-insensitive).
- AWS access key ids and secret keys, bearer tokens, JWTs, PEM private key blocks (also the key lines of a block that was cut before its END line), `Authorization` and `Cookie` header values, URLs with user info.

The text patterns also apply to JSON object keys and to the session title.

A masked value shows its length and kind, for example `[redacted: bearer token, 512 chars]`. Reveal is per block, lasts until the page reloads, and is never stored. Character counts always use the original text.

## 13. Acceptance criteria

Each criterion has one machine check. Tests carry the criterion id in their name. `npm run verify` runs all of them and writes evidence under `evidence/`.

| Id | Criterion | Check |
|---|---|---|
| AC-01 | Discovery lists every fixture session and marks the live one | Unit |
| AC-02 | A lease that names a dead pid does not mark a session live | Unit |
| AC-03 | The tailer yields the same events for every chunking of the same bytes | Property |
| AC-04 | A truncated file resets the tailer without a crash or a duplicate | Unit |
| AC-05 | A malformed line, an unknown type and a missing field each yield a counted, visible result | Unit, drift fixture |
| AC-06 | Turn grouping, call and result pairing, MCP names, skill loads and tool status match the golden files | Golden |
| AC-07 | R-1, R-2 and R-3 reproduce the golden tokens and percentages | Golden |
| AC-08 | R-4 reproduces the always-on split of the golden session | Golden |
| AC-09 | R-10 holds for generated event sequences | Property |
| AC-10 | Compaction evicts the right range and treats the placeholder 20 as unknown | Golden |
| AC-11 | A sub-agent run builds its own ledger and the parent counts only the exchange | Golden |
| AC-12 | Credits, model, effort, request counts and switch markers match the golden files | Golden |
| AC-13 | A user manifest adds a block type and a bad manifest is rejected with a reason | Unit |
| AC-14 | A stub estimator changes token values and no UI code | Unit |
| AC-15 | Every secret in the secrets fixture is masked, and reveal returns the original | Unit |
| AC-16 | The server refuses a foreign `Host`, a cross-site request and a traversal path, and binds only 127.0.0.1 | Integration |
| AC-17 | A run over a fixture store changes no byte and no mtime in it, and the tool writes no file that holds fixture content | Integration |
| AC-18 | An appended line reaches a stream client in 200 ms or less at p95 | Bench |
| AC-19 | The live view shows a new block after an append with no reload | End-to-end |
| AC-20 | Filters by harness part, by turn and by a turn × part cell show the right rows and leave the totals unchanged. Evicted blocks look different | End-to-end |
| AC-21 | The figures and the findings lead to the right items, and the blocks table shows the 15 largest blocks, then all, in the right order | End-to-end |
| AC-22 | The inspector shows content, percentages and provenance, and renders 256 KB of JSON in 100 ms or less at p95 (130 ms or less on the GitHub Actions runner, 500 ms or less on its macOS runner) | End-to-end, bench |
| AC-23 | The JSON view highlights, collapses and wraps at 120 | Component |
| AC-24 | The stale indicator appears between 2 s and 3 s after the stream stops, and clears on recovery | End-to-end |
| AC-25 | With 10,000 blocks at 95 percent, no long task exceeds 1 s and a filter responds in 100 ms or less (500 ms or less on the GitHub Actions macOS runner) | Bench |
| AC-26 | Each harness part has a distinct color and a label, each block type has a label, and the page has no critical accessibility violation | End-to-end |
| AC-27 | The startup view lists every always-on block of the golden session with the right sizes | End-to-end |
| AC-28 | `kcv doctor` reports unknown types and missing fields for the drift fixture and prints no content | Integration |
| AC-29 | The page shows ok, failed and denied tool calls, a skill load, a steering inclusion and a sub-agent run for the golden session | End-to-end |
| AC-30 | Type check, lint and the dependency rule (`src/core` imports neither `src/server` nor `src/web`) pass | Static |

## 14. Open questions

Closed on 2026-12-23. The owner's answers are entries D-01 to D-06 in `docs/decisions.md`. `docs/ledger-contract.md` settles the remaining choices in sections 6 to 8.
