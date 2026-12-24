# kirocli-context-viewer: tasks

Status: draft 1, 2026-12-23. Read with `docs/spec.md` and `docs/plan.md`.

How to use this file:

- This file is the task state. Tick a box only when the listed criteria pass in `npm run verify`.
- Start each task with a failing test whose name carries the criterion id, for example `AC-03 tailer chunking invariance`.
- Add a task here when you find work that is not listed. Do not delete a task. Mark a dropped task with the reason.
- "Depends on" lists the tasks that must be done first. Tasks with no shared dependency can run in parallel.
- "Model" is the suggested agent model for delegated work (see `docs/plan.md` section 6).

Rule references such as R-4 point to `docs/spec.md` section 7. FR and NFR ids point to sections 9 and 10. AC ids point to section 13.

## M0 Foundations

Gate: `npm run verify -- --through M0` exits 0. AC-30 passes. Every other criterion is listed as "not implemented".

- [x] **T0.1 Scaffold the repository.** `package.json` (ESM, Node 22 or later), `tsconfig` in strict mode, Vitest, lint, and the folder layout from spec section 11.4. Add an import-boundary rule: `src/core` imports neither `src/server` nor `src/web`. Criteria: AC-30. Model: Haiku 5.5.
- [x] **T0.2 Build the verify script.** `npm run verify` runs static checks, unit, golden, property, integration, end-to-end and bench suites. It maps tests to criteria by the id in the test name. It writes `evidence/summary.md` with one row per criterion: id, check, result, link. It fails on a failed criterion, on a fixture lock mismatch, and on a required criterion with no test. `--through <milestone>` limits the required criteria to that milestone and the ones before it. With no flag, all 30 are required. Depends on: T0.1. Model: Sonnet 5.5.
- [x] **T0.3 Write the core types.** `Block`, `WindowState`, `Snapshot`, `Delta`, `TurnSummary`, `Credits`, `Provenance` and the manifest schema, from spec sections 6 and 11.3. Depends on: T0.1. Model: Sonnet 5.5.
- [x] **T0.4 Build the synthetic fixtures.** Fixtures `f01` to `f09` and the `live-writer` script from plan section 4.3. Generate each fixture from a readable definition so every number is intentional. Use the store layout and field names in `context/kirocli-sessions-traces.md`. Use invented content only. Add the generator for `f10-large`. Depends on: T0.1. Model: Sonnet 5.5.
- [x] **T0.5 Write the golden files.** For each fixture, write the expected blocks, window state, turn summaries and credits by applying spec sections 6, 7 and 8 by hand. The agent that writes them receives the spec and the fixtures only, not the implementation. Write `fixtures/LOCK.sha256` over all fixtures and golden files. Depends on: T0.3, T0.4. Model: Sonnet 5.5, a different agent than the one that implements M2.
- [x] **T0.6 Add the CI workflow.** Run `npm run verify` on every pull request. Depends on: T0.2. Model: Haiku 5.5.

## M1 Read path

Gate: AC-01 to AC-06 and AC-28 pass.

- [x] **T1.1 Store discovery.** A file-system port, session enumeration under `<kiro-home>/sessions/*/sess_*/`, `session.json` header read, sub-execution and tool-output listings. Skip `sessions/cli`. Criteria: AC-01. Depends on: T0.3, T0.4. Model: Sonnet 5.5.
- [x] **T1.2 Liveness.** Read the lease file and the `.lock` file. A session is live when the pid is alive and `messages.jsonl` changed recently. Criteria: AC-02. Depends on: T1.1. Model: Sonnet 5.5.
- [x] **T1.3 Tailer.** Read from a byte offset. Frame complete lines. Keep a trailing partial line for the next read. Reset when the file is shorter than the offset. Watch with `fs.watch` and a 250 ms stat poll. Detect new files in `sub-executions/`. Criteria: AC-03, AC-04. Depends on: T0.3. Model: Sonnet 5.5.
- [x] **T1.4 Adapter.** Decode the envelope and every event type in `context/kirocli-sessions-traces.md` section 7. Turn an unknown type into an `unknown` event. Count malformed lines and missing fields. Do not decode image payloads. This is the only module that holds kiro-cli field names. Criteria: AC-05. Depends on: T0.3, T0.4. Model: Sonnet 5.5.
- [x] **T1.5 Derivations.** Turn grouping, call and result pairing, approval buffering, MCP server and tool names, skill loads, `tool_load`, tool status and failure reasons, spill file detection. Port the rules in `context/kirocli-sessions-traces.md` section 10. Criteria: AC-06. Depends on: T1.4. Model: Sonnet 5.5.
- [x] **T1.6 `kcv doctor`, part 1.** Scan the newest sessions of a store. Report event type counts, unknown types, missing fields and malformed lines. Print key names, types and counts only. Criteria: AC-28. Depends on: T1.1, T1.4. Model: Sonnet 5.5.

## M2 Context model

Gate: AC-07 to AC-14 pass.

- [x] **T2.1 Manifest.** The built-in manifest with every type in spec section 6.2. Load, validate, merge a user manifest by `id`, match events to types, reload on change. Reject a bad manifest with the reason and keep the built-in one. Criteria: AC-13. Depends on: T0.3. Model: Sonnet 5.5.
- [x] **T2.2 Token estimator.** The `TokenEstimator` interface and the calibrated estimator (ratio from the last breakdown, 2.6 before the first). Selection per model id. Criteria: AC-14. Depends on: T0.3. Model: Sonnet 5.5.
- [x] **T2.3 Reducer core.** A reducer `reduce(state, event)` that updates the state in place (D-28; `view(state)` is the pure function) and creates blocks from events with counted characters, byte ranges and metadata. Apply R-7. Depends on: T1.5, T2.1. Model: Opus 5.5.
- [x] **T2.4 Anchors.** R-1, R-2, R-3, R-5 and the reconciliation residual R-11. Criteria: AC-07. Depends on: T2.2, T2.3. Model: Opus 5.5.
- [x] **T2.5 Always-on split.** R-4 from `session_start`, steering additions from `steering_inclusion`, and R-6 for the first turn. Criteria: AC-08. Depends on: T2.4. Model: Opus 5.5.
- [x] **T2.6 Compaction and revert.** R-8: eviction, epochs, the placeholder value 20. Criteria: AC-10. Depends on: T2.4. Model: Opus 5.5.
- [x] **T2.7 Sub-agent ledgers.** R-9: one ledger per child file, the parent counts the exchange only. Criteria: AC-11. Depends on: T2.3. Model: Opus 5.5.
- [x] **T2.8 Credits, model and turns.** Spec section 8: `creditSplit`, turn credits, request counts, response model, switch markers, turn summaries, approval wait time. Criteria: AC-12. Depends on: T2.3. Model: Sonnet 5.5.
- [x] **T2.9 `kcv doctor`, part 2.** Add the reconciliation residual per category and the R-4 formula check over real sessions. Print numbers only. Depends on: T1.6, T2.5. Model: Sonnet 5.5.
- [x] **T2.10 Invariant property tests.** R-10 over generated event sequences, including compactions and missing breakdowns. Criteria: AC-09. Depends on: T2.6. Model: Sonnet 5.5.

## M3 Server

Gate: AC-15 to AC-18 pass.

- [x] **T3.1 HTTP server and guards.** Node `http` on 127.0.0.1 only. `Host` allowlist, `Sec-Fetch-Site` check, CSP and the other response headers from `context/kirocli-sessions-traces.md` section 12. Ids matched against directory listings. Criteria: AC-16. Depends on: T0.3. Model: Sonnet 5.5.
- [x] **T3.2 Session registry and stream.** One tailer and ledger per followed session. `snapshot`, `delta` batches, `heartbeat` every 500 ms, resume with `Last-Event-ID`. Stop the tailer when the last client leaves. Criteria: AC-18. Depends on: T1.3, T2.4, T3.1. Model: Sonnet 5.5.
- [x] **T3.3 Content reads.** Read block content by byte range on request. Detect `json`, `markdown` or `text`. Link a spill file when one exists. Depends on: T3.1, T2.3. Model: Sonnet 5.5.
- [x] **T3.4 Redaction.** Spec section 12. Mask on the server. Reveal per block with the `X-KCV-Reveal` header. Character counts use the original text. Criteria: AC-15. Depends on: T0.3. Model: Sonnet 5.5.
- [x] **T3.5 Read-only audit.** A test that runs the server over a fixture store, then proves that no byte and no mtime changed there and that the tool wrote no file that holds fixture content. Criteria: AC-17. Depends on: T3.2, T3.3. Model: Sonnet 5.5.
- [x] **T3.6 Command line.** `kcv serve` and its flags from spec section 11.1. Print the URL and the bound address. Depends on: T3.2. Model: Haiku 5.5.

## M4 User interface

Gate: AC-19 to AC-24, AC-26, AC-27 and AC-29 pass.

- [x] **T4.1 App shell and stream client.** React and Vite. A state store that applies snapshots and deltas once per animation frame. The stale indicator and the idle state. Criteria: AC-19, AC-24. Depends on: T3.2. Model: Sonnet 5.5.
- [x] **T4.2 Session picker.** FR-1: the list of sessions, with agent, model, workspace, last activity, context percentage and credits. D-62 replaced the first order with launch time, the session launched last first. Depends on: T4.1. Model: Sonnet 5.5.
- [x] **T4.3 Window bar and legend.** FR-3 and FR-4: used and free space by block type, color and icon with label from the manifest. Criteria: AC-26. Depends on: T4.1. Model: Sonnet 5.5.
- [x] **T4.4 Block list and filters.** FR-5 and FR-6: a virtualized list, filters by type, group, status, turn, scope and title text. Criteria: AC-20. Depends on: T4.1. Model: Sonnet 5.5.
- [x] **T4.5 Largest consumers.** FR-7: top 5, expand to 20, by block and by type, tool, MCP server, skill and steering file. Criteria: AC-21. Depends on: T4.4. Model: Sonnet 5.5.
- [x] **T4.6 Drill-down and JSON view.** FR-8 and FR-9: content, metadata, both percentages, provenance, redaction with reveal. JSON with highlighting, collapsible nodes and wrapping at 120. Insert content as text, never as HTML. Criteria: AC-22, AC-23. Depends on: T3.3, T3.4, T4.4. Model: Sonnet 5.5.
- [x] **T4.7 Activity feed.** FR-10: tool calls with status, skill loads, steering inclusions, hooks, sub-agent starts and ends, compactions. Criteria: AC-29. Depends on: T4.1. Model: Sonnet 5.5.
- [x] **T4.8 Startup budget.** FR-11: every always-on block with its size at the first anchor, and the preview from R-6 during the first turn. Criteria: AC-27. Depends on: T4.3. Model: Sonnet 5.5.
- [x] **T4.9 Timeline, turns and sub-agents.** FR-12 to FR-15: context percentage per request with markers, credits, model, effort and requests per turn, the sub-agent ledger view, the evicted toggle. Add end-to-end checks named `AC-10 ui`, `AC-11 ui` and `AC-12 ui`. Depends on: T4.4. Model: Sonnet 5.5.

## M5 Hardening and release

Gate: `npm run verify` exits 0 with all 30 criteria. The independent review has no blocking finding.

- [x] **T5.1 Benches.** Stream latency (AC-18), drill-down at 256 KB (AC-22), 10,000 and 50,000 blocks at 95 percent (AC-25), 50 MB load (NFR-P4). Each bench writes JSON with p50, p95 and the threshold. Depends on: M4. Model: Sonnet 5.5.
- [x] **T5.2 Accessibility.** Run axe in the end-to-end suite. Fix every critical violation. Check keyboard access to filters and drill-down. Criteria: AC-26. Depends on: M4. Model: Sonnet 5.5.
- [x] **T5.3 Exposure sweep.** Search the project for `0.0.0.0`, `[::]`, `listen(` and `--host`. Prove with `ss` that the running server listens on 127.0.0.1 only. Record the result in `evidence/`. Depends on: T3.6. Model: Sonnet 5.5.
- [x] **T5.4 README.** Write the root `README.md` for a human reader: what the tool shows, install, run, how to read the numbers and their provenance, limits, privacy. Depends on: M4. Model: Sonnet 5.5.
- [x] **T5.5 Real-store check.** Run `kcv doctor` on the local store. Record counts, unknown types and residuals in `evidence/doctor.md`. Record no content. Depends on: T2.9. Model: none, run by the lead agent.
- [x] **T5.6 Independent review.** The owner starts this review with a different model and read-only tools. The build agent does not run it. Depends on: T5.1 to T5.5.
- [x] **T5.7 Package.** The `kcv` bin entry, a production build of the UI served by the tool, and a version tag. Depends on: T5.6. Model: Haiku 5.5.

## M6 Findings (optional, not approved)

- [ ] **T6.1 Findings rules.** FR-17. Write the criteria first when the owner approves this milestone.

## Criterion coverage

| Criterion | Task | Criterion | Task | Criterion | Task |
|---|---|---|---|---|---|
| AC-01 | T1.1 | AC-11 | T2.7 | AC-21 | T4.5 |
| AC-02 | T1.2 | AC-12 | T2.8 | AC-22 | T4.6, T5.1 |
| AC-03 | T1.3 | AC-13 | T2.1 | AC-23 | T4.6 |
| AC-04 | T1.3 | AC-14 | T2.2 | AC-24 | T4.1 |
| AC-05 | T1.4 | AC-15 | T3.4 | AC-25 | T5.1 |
| AC-06 | T1.5 | AC-16 | T3.1 | AC-26 | T4.3, T5.2 |
| AC-07 | T2.4 | AC-17 | T3.5 | AC-27 | T4.8 |
| AC-08 | T2.5 | AC-18 | T3.2, T5.1 | AC-28 | T1.6 |
| AC-09 | T2.10 | AC-19 | T4.1 | AC-29 | T4.7 |
| AC-10 | T2.6 | AC-20 | T4.4 | AC-30 | T0.1 |
