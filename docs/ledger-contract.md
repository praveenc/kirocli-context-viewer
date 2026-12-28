# Ledger contract

Status: part of the spec (decision D-08). Read with `docs/spec.md` sections 6 to 8. Where the spec leaves a choice open, this file makes it. Where they disagree, this file wins and the difference is listed in `docs/decisions.md`.

Two parties read this file: the author of the golden files and the author of the ledger reducer. Neither reads the other's work.

## 1. Inputs

- One session folder: `session.json`, `messages.jsonl`, `sub-executions/<id>.jsonl`, `tool-outputs/`.
- Lines are read in file order. "Line index" is 0-based. "Offset" is the byte offset of the first byte of the line.
- A line is one JSON object `{id, timestamp, payload}`. The event type is `payload.type`.
- Text after the last newline is not a line until its newline arrives. It makes no block and is not counted as malformed.

## 2. Counting characters

- `len(x)` is the JavaScript `String.length` of `x` (UTF-16 code units).
- `text(content)`: a string is itself. An array joins `text` of each item with `"\n"`, skipping empty ones. An object gives its `text` field or `""`. Anything else is `""`.
- `ser(v)`: `JSON.stringify(v)` with no spacing. For tool-call `args`, drop a top-level `_meta` key first.
- `tool_result` content: `text(content)` when it is a string, else `ser(content)`.

## 3. Blocks made from lines (main file)

Block id: `m:<offset>` for `messages.jsonl`, `s/<subExecutionId>:<offset>` for a child file.

| Line | Block type | Category | chars | Notes |
|---|---|---|---|---|
| `user` that opens a turn | `user.prompt` | history | `len(text(content))` | `meta.images` = count of `images[]` |
| `user` with `source: "steer"` or `_meta.kiro.syntheticUserMessageReason` | `user.synthetic` | history | same | Does not open a turn |
| `assistant`, `operationType: Say` (or missing) | `assistant.response` | history | `len(text(content))` | |
| `assistant`, `Reasoning` | `assistant.reasoning` | history | same | |
| `assistant`, `Summary` | `compaction.summary` | history | same | |
| `tool_call` | `tool.call` | toolIO | `len(ser(args))` | No block when `toolName` is `fetch_cloud_config` |
| `tool_result` of a skill load (section 7) with a success status | `skill.body` | skills | content length (section 2) | `meta.skill` = `displayName` |
| `tool_result` of a `tool_load` call | `tools.loaded_specs` | toolIO | same | |
| any other `tool_result` | `tool.result` | toolIO | same | No block for a `fetch_cloud_config` result |
| `sub_agent_start` | `subagent.exchange` | toolIO | `len(prompt)` | `meta.subExecutionId` = `subSessionId`, `meta.agent` = `subAgentName` |
| `sub_agent_complete` | `subagent.exchange` | toolIO | `len(response ?? errorMessage ?? "")` | same meta |
| `ContextualHookInvoked` | `hook` | other | 0 | `meta.hook` = `name` |
| `steering_inclusion` document object with a string `content` | `steering.global` or `steering.workspace` by `scope` (default global) | steering | `len(content)` | Id `steering:<doc.id>`. No new block when that id exists; the activity feed still shows it. A document given only as a URI string, or with no `content`, makes no block |
| a `payload.type` that the adapter does not know | `unknown` | other | `len(ser(payload))` | `meta.eventType` |
| a line that is not valid JSON | none | | | Counted in diagnostics |

Lines that make no block: `agent_note`, `turn_start`, `turn_end`, `session_event`, `pending_interaction`, `interaction_resolved`, `session_metadata`, `usage_summary`, `session_start` (it makes always-on blocks, section 4), `tombstone`.

A line whose envelope has no `payload` object, or whose `payload.type` is not a string, is an `unknown` block with `meta.eventType: "(none)"` and counts one missing field `envelope.payload.type`.

Required fields: a line that lacks one of these counts one missing field `<type>.<field>` and still makes its block, with `""`, `{}` or 0 in place of the missing value.

| Type | Required fields |
|---|---|
| `user` | `content` |
| `assistant` | `content` |
| `tool_call` | `toolCallId`, `toolName` |
| `tool_result` | `toolCallId`, `content` |
| `session_metadata` | `key`, `value` |
| `sub_agent_start` | `subSessionId`, `prompt` |
| `sub_agent_complete` | `subSessionId` |
| `tombstone` | `kind` |

## 4. Always-on blocks

Ids have the form `<category>:<name>`.

| Id | Type | Made when | chars | chars provenance |
|---|---|---|---|---|
| `kiroInstructions:system` | `system.instructions` | A breakdown has `kiroInstructions.chars > 0`, or a `session_start` arrives | Before the first `session_start`: the breakdown value. After it: the R-4 formula | `reported`, then `derived` |
| `toolSpecs:builtin` | `tools.builtin_specs` | Breakdown value > 0 | breakdown value | `reported` |
| `mcpTools:mcp` | `tools.mcp_specs` | same | same | `reported` |
| `skillsIndex:index` | `index.skills` | same | same; `meta.count` | `reported` |
| `agentsIndex:index` | `index.agents` | same | same; `meta.count` | `reported` |
| `powersIndex:index` | `index.powers` | same | same | `reported` |
| `memory:memory` | `memory` | same | same | `reported` |
| `workspace:workspace` | `workspace` | same | same; the four sub-fields in `meta` | `reported` |
| `attachedFiles:files` | `attached_file` | same | same | `reported` |
| `steering:<doc.id>` | `steering.global` or `steering.workspace` | `session_start.steeringDocuments[]` with content | `len(content)` | `derived` |
| `steering:<uri>` | `resource.agent_file` | `session_start.composition.steeringFiles[]` | its `chars` | `reported` |

- Once made, a category block keeps its id. A later breakdown updates its chars. A value of 0 sets chars to 0.
- R-4 formula: `len(content) - sum(steeringFiles.chars) - learningsChars - knowledgeChars + len(text(agent_note.content))`, with the last `agent_note` before the `session_start`. No `agent_note` adds 0.
- A later `session_start` (agent change) replaces the per-item steering blocks: ids it lists are updated, earlier steering ids it does not list become evicted.
- `media` and `cache` make no blocks in version 1. The breakdown `media` counts go to `window.media`.

## 5. Groups and categories

| Category | Group of its unattributed block |
|---|---|
| kiroInstructions, toolSpecs, mcpTools, skillsIndex, agentsIndex, powersIndex, steering, memory, workspace | always-on |
| skills, attachedFiles | on-demand |
| history | conversation |
| toolIO | tool-io |
| other | other |

Block type groups are in spec section 6.2. Each block belongs to exactly one category, given above.

## 6. Turns

- `turnIndex` starts at 1. A `user` line that opens a turn starts turn n+1.
- A block before the first opening prompt has `turnIndex` 1. A block after a `turn_end` and before the next opening prompt has the next index.
- Always-on blocks and unattributed blocks have no `turnIndex`.
- A child block has the `turnIndex` of the parent `sub_agent_start` with the same `subSessionId`.

## 7. Tool status

Apply in order. The call block and the result block carry the same status.

1. `tool_call.status: denied` or a `_meta.kiro.policyDenial` sets the call to `denied` before the result arrives.
2. On the result: success when `success` is not `false` and the content is not a JSON object with `isError: true`, `success: false`, `content.success: false`, or a top-level `status` of `error` or `failed` next to a non-empty string `error` or `message` (D-146). Success gives `ok`. For the last shape, the reason is the first line of that text, redacted.
3. On failure, the first of these phrases found in the lower-cased first 600 characters of the content decides: "the user rejected" → denied, "user denied tool execution" → denied, "blocked by a permission rule" → denied, "denied by user's permissions" → denied, "tool use was not permitted" → denied, "cancelled before it was approved" → cancelled, "cancelled before it ran" → cancelled, "tool use was cancelled by the user" → cancelled, "tool execution was cancelled by the user" → cancelled, "[cancelled]" → cancelled, "has not been loaded yet" → failed, "command timed out" → failed, "mcp tool error" → failed.
4. Else a failure keeps `denied` from step 1, or is `failed`.
5. A call with no result when its turn's `turn_end` arrives is `missing`. A call with no result in a turn without `turn_end` is `pending`.
6. `subagent.exchange`: the start block is `pending` until the matching complete line, then both are `ok` when `status` is `success`, else `failed`.
7. Other blocks have no status.

Tool name in `meta.tool`, server in `meta.server`:

- `toolName: tool_call` with `args.tool_id` like `srv::name`: tool `srv::name`, server `srv`. The id `tool::name` is a built-in tool that loads on demand: tool `name`, no server (D-106).
- `toolName` starting `mcp_` with `_meta.kiro.serverName`: tool `<server>::<x>` where `x` is the part after `/` of a `title` like `@server/x`, else `toolName`.
- Otherwise tool is `toolName`, server is `_meta.kiro.serverName` when present.
- Skill load: a call is a skill load when `_meta.kiro.disclosedContext.type` is `skill` on the call or on its result, or when it is a `load_resource` call with `args.id` like `skill::name` (D-30, D-147). A `skill::` id is never a loaded tool.
- A result for an unknown `toolCallId` has tool `(unknown tool)`.

## 8. Tokens and percentages

Symbols:

- `S`: window size. The latest breakdown `window.sizeTokens`; else `session.json.skillCatalogueContextWindow.tokens` (reported); else the manifest `windowSizes` entry for the model (derived); else 1,000,000 (estimated).
- `U`: the current usage percentage, or unknown. Set by each `contextUsage` value and by each breakdown `window.usagePercentage`. Unknown at start.
- `T = U / 100 * S` when `U` is known.
- Placeholder: a summarization tombstone sets `U` to unknown. The first `contextUsage` after it is ignored when it is exactly 20.
- `B`: the latest breakdown, with `T_B` (its `T`) and ratio `r = totalChars / T_B`. Before any breakdown `r = 2.6`.
- `raw(b) = chars(b) / r`.
- `seqU`: the line index of the latest line that set `U` to a known value.

Main-scope blocks that are in the window fall into these sets:

- Anchored: blocks that existed when `B` was allocated (8.1). They keep an anchored value `a(b)`.
- Covered: not anchored, made on a line before `seqU`.
- Fresh: not anchored, made on or after `seqU`, or any not-anchored block when `U` is unknown.

### 8.1 At a breakdown

For each category `c` with reported chars `R_c`:

1. `K_c = R_c / totalChars * T_B` (0 when `totalChars` is 0).
2. `F_c` = sum of chars of the in-window blocks of `c`, not counting `unattributed:<c>`.
3. When `F_c < R_c`, the block `unattributed:<c>` exists with chars `R_c - F_c` (provenance `derived`). Otherwise it does not exist.
4. Each block of `c` (with the unattributed block) gets `a(b) = chars(b) / max(R_c, F_c) * K_c`.
5. A category with `F_c > R_c` is flagged `overCounted`.
6. Residual for R-11: `counted = F_c`, `reported = R_c`.

Every in-window main block becomes anchored. The covered and fresh sets become empty.

On a `session_start` after a breakdown, step 1 to 5 run again for `kiroInstructions` and `steering` only, with the same `B`. The new always-on blocks become anchored.

### 8.2 Displayed tokens

`A` = sum of `a(b)` over anchored in-window blocks. `Pc` = sum of `raw` over covered blocks.

When a breakdown exists and `U` is known:

- `T >= A`: anchored blocks show `a(b)`. Covered blocks show `raw(b) * (T - A) / Pc`. When `Pc` is 0 and `T - A > 0`, the block `unattributed:since-anchor` (group conversation, category history, chars 0) shows `T - A`. It does not exist otherwise.
- `T < A`: covered blocks show 0. Let `AO` be the anchored always-on sum and `D = A - AO`. When `T >= AO`, anchored non-always-on blocks show `a(b) * (T - AO) / D`. Else they show 0 and always-on blocks show `a(b) * T / AO`.

When no breakdown exists and `U` is known:

- The block `unattributed:always-on` (group always-on, chars 0) exists.
- `Pc <= T`: covered blocks show `raw(b)`; `unattributed:always-on` shows `T - Pc`.
- `Pc > T`: covered blocks show `raw(b) * T / Pc`; `unattributed:always-on` shows 0.

When `U` is unknown: anchored blocks show `a(b)`, others show `raw(b)`. An existing `unattributed:always-on` shows 0.

Fresh blocks always show `raw(b)`.

Evicted blocks show 0 tokens and 0 percent and keep their chars.

### 8.3 Totals and percentages

- `usedTokens = T` when `U` is known, else the sum of displayed tokens of in-window main blocks.
- `usagePercentage = U` when known, else `usedTokens / S * 100`. `usageKnown` says which.
- `pctOfWindow = tokens / S * 100`. `pctOfUsed = tokens / usedTokens * 100`, 0 when `usedTokens` is 0.

### 8.4 Provenance

- chars: as in sections 3 and 4. Line blocks: `derived`. Unattributed: `derived`, or `estimated` for `unattributed:always-on` and `unattributed:since-anchor`.
- tokens: `derived` for an anchored block that is the only block in its category at the last allocation (`F_c` equals its chars and no unattributed block). `estimated` for every other block.

## 9. Compaction and revert

- `tombstone{kind: summarization}`: every Conversation and Tool I/O block on a line before the line whose envelope `id` equals `effectiveFromMessageId` becomes evicted. When no line has that id, every Conversation and Tool I/O block before the tombstone becomes evicted. Unattributed blocks of history and toolIO are deleted. `epoch` increments by 1. `U` becomes unknown (placeholder rule in section 8).
- `tombstone{kind: checkpoint_revert}`: every block that is not always-on, from the line with id `effectiveFromMessageId` (inclusive) to the tombstone, becomes evicted. `U` and `epoch` do not change.
- An evicted block leaves the anchored set.

## 10. Sub-agents

- Each child file has its own ledger. Its blocks use section 3, scope `{subExecutionId, agent}`, where `agent` is the `subAgentName` of the parent start line, or `unknown`.
- Child tokens are `chars / 2.6`, provenance `estimated`. `pctOfWindow` is 0. `pctOfUsed` is against the sum of the child's tokens.
- A child call with no result is `missing` when the parent file has the `sub_agent_complete` line for that child, else `pending`.
- Child blocks never enter the parent ledger. The parent counts only its `subagent.exchange` blocks.

## 11. Credits, model, turns

- Session credits: the latest `creditSplit` value `{main, delegated, auxiliary}`; `total` is their sum. `null` before the first one.
- Turn credits: the sum of `usage` over `promptTurnSummaries[]` with `unit: credit`. An empty or missing list gives `null`.
- Request credits: each usage point carries `credits`, the rise of `creditSplit.main` since the previous point (rounded to 6 decimals, never below 0). With no `creditSplit` since the previous point it is `null`. A `creditSplit` that no point follows before the `usage_summary` adds its rise to the last point of that turn.
- Model normalization: drop text up to and including the last `::`, trim, lower-case, replace runs of spaces with `-`, replace `-` between two digits with `.`.
- Session model: normalized `session.json.modelId`. Effort: `effortLevel`. Agent: `agentMode`.
- Turn model: the first normalized `reasoningModelId` in the turn (main scope), else the previous turn's, else the session model.
- Turn agent: the first `_meta.kiro.agentMode` in the turn (main scope), else the previous turn's, else `session.json.agentMode`.
- Markers: one marker each time the normalized `reasoningModelId` of a main `assistant` line differs from the previous one (`kind: model`), and each time a main line's `_meta.kiro.agentMode` differs from the previous one seen (`kind: agent`). Fields: `kind`, `from`, `to`, `turnIndex`, `line`.
- Turn requests: `usage_summary.requestIds.length` (reported); without a `usage_summary`, the count of `contextUsage` lines in the turn (derived, `requestsProvenance`).
- Approval wait: for each `toolCallId`, `interaction_resolved.timestamp - pending_interaction.timestamp` in ms, summed per turn.
- Turn `contextPct`: the last known `U` in the turn, else `null`.

## 12. Activity feed

One item per line in the main file, in file order:

| Source | Item |
|---|---|
| `tool_call` (not `fetch_cloud_config`) | `{kind: "tool", tool, status}`, status updated by the result |
| skill `disclose_context` result with success | `{kind: "skill", name}` |
| `steering_inclusion` | one `{kind: "steering", name}` per document; name is `displayName`, else `id`, else the URI string |
| `ContextualHookInvoked` | `{kind: "hook", name, status}` |
| `sub_agent_start` | `{kind: "subagent_start", agent}` |
| `sub_agent_complete` | `{kind: "subagent_end", agent, status}` |
| summarization tombstone | `{kind: "compaction"}` |
| revert tombstone | `{kind: "revert"}` |

## 13. Golden files

One file per fixture: `fixtures/golden/<fixture>.json`.

```json
{
  "fixture": "f02-tools",
  "sessionId": "sess_...",
  "session": { "model": "claude-opus-5.5", "effort": "high", "agent": "..." },
  "checkpoints": [
    {
      "after": "end",
      "window": { "sizeTokens": 0, "usedTokens": 0, "usagePercentage": 0, "usageKnown": true, "epoch": 0,
                  "residuals": [{ "category": "history", "reported": 0, "counted": 0 }] },
      "blocks": [
        { "id": "m:1234", "type": "tool.result", "group": "tool-io", "category": "toolIO",
          "chars": 0, "tokens": 0, "pctOfWindow": 0, "pctOfUsed": 0,
          "provenance": { "chars": "derived", "tokens": "estimated" },
          "status": "ok", "turnIndex": 1, "inWindow": true, "scope": "main",
          "meta": { "tool": "execute_bash" } }
      ]
    }
  ],
  "turns": [{ "index": 1, "credits": 0, "requests": 0, "model": "", "agent": "", "stopReason": "end_turn", "approvalWaitMs": 0, "contextPct": 0 }],
  "credits": { "main": 0, "delegated": 0, "auxiliary": 0, "total": 0 },
  "markers": [],
  "activity": [],
  "diagnostics": { "malformedLines": 0, "unknownTypes": {}, "missingFields": {} },
  "subLedgers": { "<subExecutionId>": { "blocks": [] } }
}
```

- `after` is `"end"` or `{ "line": N }`: the state after line N of `messages.jsonl` and every child line, as the whole file set exists at the end.
- `blocks` lists every block in the ledger, evicted ones too. The test matches blocks by `id`; order does not matter. A block absent from the golden file must be absent from the ledger.
- `meta` lists only `tool`, `server`, `skill`, `agent`, `subExecutionId`, `eventType` where they apply. Other meta keys are not compared.
- `status` and `turnIndex` are omitted where section 6 or 7 gives none.
- `residuals` appear after the first breakdown and list every category of the latest breakdown.
- Numbers: chars exact. Tokens within 0.01. Percentages within 0.0001. Write tokens and percentages rounded to 6 decimals.

## 14. Fields for the dashboard

These fields come with the blocks and usage points. The golden files do not pin them; `tests/unit/data-model.test.ts` does.

- `request`: 1 plus the number of `contextUsage` lines before the block. 0 for a block that the first `session_start`, an always-on breakdown category, or a steering document before the first `contextUsage` makes. Attached files have the request of the last `contextUsage` before the breakdown that first counts them. Child blocks have none.
- `call`: made at the `tool_call` line and shared with its result. `id` is the block id of the call. `target` is the main argument: the path when the arguments have both a `path` and a `command`, else the first of command, path, pattern, query, url. `reason` follows section 7. `loads` lists the ids like `srv::name` in the arguments of `tool_load` and `load_resource`.
- `hash`: a keyed hash of the content of a tool call, a tool result or a steering document. The key changes with each start of the viewer.
- `groups` of a usage point: the displayed tokens (section 8.2) of the in-window main blocks, added up per group, right after the `contextUsage` line. When the turn's breakdown follows, the last point takes the split of that breakdown.
- A hook block has `meta.causedBy`, the id of the nearest call of its turn: the call before it, or the next call when the hook runs before a tool. Kiro CLI records no such link, so the UI says that it is inferred. `meta.trigger` is the trigger that ends the hook's name, when there is one.
- `byType` and `used` of a usage point: the same tokens as `groups`, added up per block type, and their sum. A type with 0 tokens is absent. `request` is the number of the point, from 1.
- Startup split: before the first breakdown, always-on tokens are one unattributed sum. At the first breakdown, and again at the first `session_start` after it, that sum in the earlier points is shared over the always-on types by the tokens that each type has then and that the point does not have yet. `groups` and `used` do not change.
- `evictedAt`: 1 plus the number of `contextUsage` lines before the event that removed the block. The block was in the window at every earlier request from its own on.
- `limited` of a call: its arguments name a range or a maximum (for example `limit`, `start_line`, `max_results`), or its command has `head`, `tail`, a pipe into a filter, or an option such as `--max-items`.
- `parts`: the server reads them from the block's own line, after redaction. A skill splits at the highest heading level that gives more than one section, and headings in a code block do not count. A loaded schema lists its tools. Child blocks have none.
- `prompt` of a turn: the title of the block that opened it.
- Blocks at an earlier request (replay): the main blocks with `request` up to it and `evictedAt` after it. Each type shares its `byType` tokens of that request over its blocks by characters, so the sum is `used`. What stays is one unattributed block. All of these sizes are estimates.
- Never used: an MCP schema total when no MCP tool was called; a tool of a loaded schema with no call; the skills in the index that were not loaded, at the mean size of an entry. Kiro CLI does not name the tools of the built-in and MCP totals and does not record which sections of a skill the agent used, so nothing is said about these.
