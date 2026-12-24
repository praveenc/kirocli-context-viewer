# kirocli-context-viewer: plan

Status: draft 1, 2026-12-23. Read with `docs/spec.md` (what to build) and `docs/tasks.md` (the work items).

## 1. Approach

Kiro CLI 3.14 already writes the numbers this tool needs. Each model request records a context percentage. Each turn records a breakdown of the window into 14 categories with character counts and the window size. The first turn records the agent prompt, every steering document and every agent file resource with its size. The plan is to tail those files, turn every line into a sized block, and anchor the blocks to kiro-cli's own totals.

The tool does not guess what kiro-cli sent to the model. It reads what kiro-cli says it sent, splits that as far as the disk allows, and labels the rest as unattributed.

## 2. Architecture

```text
 ~/.kiro/sessions/<hash>/sess_<id>/          (read-only)
   session.json  messages.jsonl  sub-executions/*.jsonl  tool-outputs/*
        |
        v
 +-------------+   +-----------+   +-----------+   +------------------+
 | store       |-->| tail      |-->| adapter   |-->| ledger (reducer) |
 | discovery,  |   | offsets,  |   | 3.x event |   | blocks, anchors, |
 | liveness    |   | framing   |   | decoding  |   | epochs, credits  |
 +-------------+   +-----------+   +-----------+   +---------+--------+
                                    manifest ----------^      |
                                    token estimator ---^      v
                                                     +------------------+
                                                     | server           |
                                                     | SSE deltas,      |
                                                     | content reads,   |
                                                     | redaction, guards|
                                                     +---------+--------+
                                                               | 127.0.0.1
                                                               v
                                                     +------------------+
                                                     | web UI           |
                                                     | window bar, list,|
                                                     | filters, top N,  |
                                                     | drill-down, feed |
                                                     +------------------+
```

Data flow for one event: kiro-cli appends a line; the watcher fires; the tailer reads from its byte offset and frames complete lines; the adapter decodes the envelope; the manifest classifies the event; the reducer adds or updates blocks and totals; the server sends one delta; the UI applies it in the next animation frame.

The server keeps block records and byte ranges in memory. It reads block content from disk only when the user opens a block. A 67 MB session therefore costs a few megabytes of memory.

## 3. Decisions

| Decision | Choice | Alternatives considered | Reason |
|---|---|---|---|
| Source of truth for sizes | kiro-cli's `contextBreakdown` and `contextUsage`, with the viewer's own counts snapped to them | Count characters only; run a tokenizer | The anchors are exact and free. No tokenizer for these models exists locally. Own counts alone would drift without notice |
| Tokens | Derived total, estimated per block, provenance on every number | Characters only; fixed 4 characters per token | The requirement asks for tokens. The measured ratio is 1.9 to 3.0, so a fixed 4 is wrong by up to 2 times |
| Live transport | Server-sent events over loopback HTTP | WebSocket; polling | One direction is enough. SSE resumes with `Last-Event-ID` and needs no dependency |
| File watching | `fs.watch` on the session folder with a 250 ms stat poll as a fallback | Poll only; a watcher library | Native events meet the 200 ms budget. The poll covers missed events |
| Form factor | Local web UI served by the tool | Terminal UI | The requirements need color and icon channels, collapsible JSON and a list of 10,000 rows |
| UI stack | React, Vite, a list virtualizer | Preact; Svelte; plain DOM | Mature virtualizer and test tooling. The bundle size has no weight for a local tool |
| Core dependencies | Node standard library only | A web framework; a watcher library | A small attack surface and a simple install on restricted hosts |
| Store knowledge | One adapter module | Field names spread across modules | The format is undocumented and already changed between 3.12 and 3.14 |
| Block types | JSON manifest with matchers | An enum in code | Required by the maintainability requirement |
| Legacy store | Not in version 1, adapter seam kept | Build both adapters now | The legacy store has no breakdown. Scope stays small until question 2 in the spec is answered |
| Language and runtime | TypeScript strict, Node 22 or later, ESM | Bun; Deno | Required language. Node is on the target hosts |

## 4. Verification engineering

The rule from `context/verification-engineering.md`: delivered value is generation times verification. This plan sets the checks before the code.

### 4.1 Define done first

- The 30 acceptance criteria in `docs/spec.md` section 13 are the definition of done. Each one names its check type.
- Milestone 0 builds the test harness, the fixtures and the golden files before any feature code. A feature task starts with a failing test that carries its criterion id.

### 4.2 Separate the author from the judge

| Judge | What it decides |
|---|---|
| Golden files | Expected blocks, totals, turns and credits for each fixture. Written from the spec by a different agent than the one that implements the reducer. The implementer cannot edit them: `fixtures/LOCK.sha256` pins them and the verify script fails on a mismatch |
| kiro-cli's own numbers | The reconciliation rule R-11 compares the viewer's counts with the reported categories on every turn, in tests and at run time |
| Property tests | Invariants that hold for every input, not only for the cases the author thought of |
| A reviewer agent | One independent review at the release gate, by a different model, with read-only tools. It reports only merge-blocking problems with file, line and a way to show the failure |
| The owner | Reviews the evidence summary, not the diff |

### 4.3 Prefer deterministic checks

| Layer | Tool | Covers |
|---|---|---|
| Static | `tsc --noEmit`, lint, import-boundary rule | AC-30 |
| Unit | Vitest | Discovery, tailer, adapter, manifest, estimator, redaction |
| Golden | Vitest snapshots against locked JSON | Ledger output for each fixture |
| Property | fast-check | Chunking invariance of the tailer, the percentage invariant R-10, filter totals |
| Integration | Vitest with a real server on an ephemeral loopback port and a synthetic writer process | Stream latency, guards, read-only audit, doctor |
| End-to-end | Playwright, headless Chromium | Live update, filters, top N, drill-down, stale indicator, startup budget, feed |
| Bench | Scripts that emit JSON with p50, p95 and the threshold | The five performance and scale criteria |
| Accessibility | axe in Playwright | AC-26 |

Fixtures are synthetic. No real session content enters the repository.

| Fixture | Exercises |
|---|---|
| `f01-single-turn` | Envelope, one turn, one breakdown, `session_start` composition |
| `f02-tools` | Tool pass, fail, denied, policy denial, MCP dispatcher, `mcp_` name, skill load, `tool_load`, spill file |
| `f03-subagent` | `sub_agent_start`, child file, `creditSplit.delegated`, child model |
| `f04-compaction` | Tombstone, Summary line, placeholder 20, new epoch |
| `f05-revert` | `checkpoint_revert` |
| `f06-first-turn` | No breakdown and no `session_start` yet |
| `f07-drift` | Unknown event type, malformed line, missing fields, partial last line |
| `f08-switch` | Model change and agent change inside one session |
| `f09-secrets` | Every redaction pattern |
| `f10-large` | Generated: 10,000 and 50,000 blocks, one 256 KB JSON block, a 50 MB file |
| `live-writer` | A script that appends lines on a schedule, with split writes |

### 4.4 Save evidence

`npm run verify` writes `evidence/`:

- `summary.md` and `summary.json`, with one row per acceptance criterion: id, check, result, link. The summary is the artifact a reviewer reads.
- `bench/*.json`, the bench results with p50, p95 and the threshold.
- `exposure.md`, the report of the exposure test.
- `vitest.json`, `junit.xml` and `playwright.json`, the raw test reports. They hold absolute local paths, so they stay local (`.gitignore`) and go to the CI artifact (D-27).

`summary.md`, `summary.json`, `bench/*.json` and `exposure.md` are committed. `verify` writes no coverage report. Playwright writes traces and failure screenshots to `test-results/`, which is git-ignored.

### 4.5 Gate the work

- `npm run verify` is the single gate. It exits non-zero on any failed criterion, on a fixture lock mismatch, and on a required criterion with no test. `--through <milestone>` limits the required criteria to that milestone and the ones before it. With no flag, all 30 are required.
- A task is done only when its criteria pass in `verify`. A milestone is done only when all of its tasks are done.
- CI runs `verify` on every pull request. Merging needs a green run.
- `kcv doctor` is the local gate against store drift after a kiro-cli upgrade. It runs on real data, so it stays out of CI and prints no content.

### 4.6 Checks on real data

Golden tests prove the logic. They do not prove that the fixtures match what kiro-cli writes. Two local checks cover that gap:

- `kcv doctor` reports unknown event types, missing fields and the reconciliation residual per category over the newest sessions.
- The always-on formulas in R-4 were checked against 61 real sessions during planning. Task T2.9 turns that check into a doctor report.

## 5. Milestones

| Milestone | Outcome | Gate |
|---|---|---|
| M0 Foundations | Repository scaffold, `verify` script, CI, fixtures, locked golden files, evidence summary | `verify` runs and reports every criterion as "not implemented" except AC-30 |
| M1 Read path | Discovery, liveness, tailer, adapter, doctor | AC-01 to AC-06, AC-28 |
| M2 Context model | Manifest, ledger, anchors, estimator, compaction, sub-agents, credits | AC-07 to AC-14 |
| M3 Server | HTTP, SSE, content reads, redaction, guards | AC-15 to AC-18 |
| M4 UI | Picker, window bar, list, filters, top N, drill-down, feed, startup budget, timeline | AC-19 to AC-24, AC-26, AC-27, AC-29 |
| M5 Hardening and release | Benches, accessibility, security sweep, README, independent review | AC-25, all criteria green, review has no blocking finding |
| M6 Findings (optional) | FR-17 rules | Own criteria, written when the milestone is approved |

M1 and the manifest, estimator and redaction parts of M2 and M3 have no dependency on each other and can run in parallel after M0.

## 6. Work split and model choice

| Work | Agent model | Reason |
|---|---|---|
| Scaffold, config, fixture generators, CI file | Haiku 5.5 | Structured, low judgment |
| Golden files from the spec | Sonnet 5.5, separate from the implementer | Careful arithmetic, author and judge kept apart |
| Tailer, adapter, manifest, redaction, server, UI components | Sonnet 5.5 | Standard engineering against clear criteria |
| Ledger reducer and attribution rules | Opus 5.5 | The rules interact; mistakes are subtle |
| Release review | Opus 5.5, read-only, fresh context | Judgment, independent of the authors |

## 7. Risks

| Risk | Effect | Mitigation |
|---|---|---|
| The store format changes in a kiro-cli release | Wrong or missing blocks | One adapter, unknown events stay visible, `kcv doctor`, a version note in the header |
| `contextBreakdown` is missing in 9 percent of turns | No anchor for that turn | Keep the last anchor, rescale to the percentage, mark the turn as estimated |
| Per-item sizes do not exist for tool schemas and the skill index | The largest always-on categories stay as single blocks | Show counts where present. FR-17 can compare with agent config files later |
| Sub-agents have no anchor | Child numbers are estimates | State it in the child view. Parent totals stay exact |
| Session content is sensitive | Exposure through the port or logs | Loopback only, header guards, no content in logs, redaction by default, synthetic fixtures |
| A multi-user host can reach the loopback port | Other local users can read sessions | Spec question 4. Document the single-user assumption until answered |
| Very large files | Slow first load | Streaming read, byte-range content reads, progress state, no image decoding |
| The implementer bends tests to pass | False green | Locked golden files, criterion ids in test names, `verify` fails on a criterion with no test |

## 8. Not planned

- Writing metrics to a database or a file.
- Reading agent config files to predict a window before a session runs.
- Editing or tuning the agent. The viewer reports; the engineer decides.
