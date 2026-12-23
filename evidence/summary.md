# kirocli-context-viewer verification summary

- Date: 2026-12-23T21:20:26.777Z
- Commit: 4a204c577ce67bf626245d67d958e1eabebbf598
- Node: v24.18.0
- Scope: through M0
- Overall: PASS

## Steps

| Step | Result | Duration | Note |
|---|---|---|---|
| tsc | pass | 1.0 s |  |
| eslint | pass | 0.8 s |  |
| fixture lock | pass | 0.0 s |  |
| vitest | pass | 0.4 s |  |

## Criteria

| Id | Criterion | Check | Milestone | Result | Tests | Evidence |
|---|---|---|---|---|---|---|
| AC-01 | Discovery lists every fixture session and marks the live one | Unit | M1 (out of scope) | not implemented | 0/0 |  |
| AC-02 | A lease that names a dead pid does not mark a session live | Unit | M1 (out of scope) | not implemented | 0/0 |  |
| AC-03 | The tailer yields the same events for every chunking of the same bytes | Property | M1 (out of scope) | not implemented | 0/0 |  |
| AC-04 | A truncated file resets the tailer without a crash or a duplicate | Unit | M1 (out of scope) | not implemented | 0/0 |  |
| AC-05 | A malformed line, an unknown type and a missing field each yield a counted, visible result | Unit | M1 (out of scope) | not implemented | 0/0 |  |
| AC-06 | Turn grouping, call and result pairing, MCP names, skill loads and tool status match the golden files | Golden | M1 (out of scope) | not implemented | 0/0 |  |
| AC-07 | R-1, R-2 and R-3 reproduce the golden tokens and percentages | Golden | M2 (out of scope) | not implemented | 0/0 |  |
| AC-08 | R-4 reproduces the always-on split of the golden session | Golden | M2 (out of scope) | not implemented | 0/0 |  |
| AC-09 | R-10 holds for generated event sequences | Property | M2 (out of scope) | not implemented | 0/0 |  |
| AC-10 | Compaction evicts the right range and treats the placeholder 20 as unknown | Golden | M2 (out of scope) | not implemented | 0/0 |  |
| AC-11 | A sub-agent run builds its own ledger and the parent counts only the exchange | Golden | M2 (out of scope) | not implemented | 0/0 |  |
| AC-12 | Credits, model, effort, request counts and switch markers match the golden files | Golden | M2 (out of scope) | not implemented | 0/0 |  |
| AC-13 | A user manifest adds a block type and a bad manifest is rejected with a reason | Unit | M2 (out of scope) | not implemented | 0/0 |  |
| AC-14 | A stub estimator changes token values and no UI code | Unit | M2 (out of scope) | not implemented | 0/0 |  |
| AC-15 | Every secret in the secrets fixture is masked, and reveal returns the original | Unit | M3 (out of scope) | not implemented | 0/0 |  |
| AC-16 | The server refuses a foreign Host, a cross-site request and a traversal path, and binds only 127.0.0.1 | Integration | M3 (out of scope) | not implemented | 0/0 |  |
| AC-17 | A run over a fixture store changes no byte and no mtime in it, and the tool writes no file that holds fixture content | Integration | M3 (out of scope) | not implemented | 0/0 |  |
| AC-18 | An appended line reaches a stream client in 200 ms or less at p95 | Bench | M3 (out of scope) | not implemented | 0/0 |  |
| AC-19 | The live view shows a new block after an append with no reload | End-to-end | M4 (out of scope) | not implemented | 0/0 |  |
| AC-20 | Filters by type, status, turn and scope show the right rows and leave the totals unchanged | End-to-end | M4 (out of scope) | not implemented | 0/0 |  |
| AC-21 | Largest consumers shows 5, then 20, in the right order | End-to-end | M4 (out of scope) | not implemented | 0/0 |  |
| AC-22 | Drill-down shows content, percentages and provenance, and renders 256 KB of JSON in 100 ms or less at p95 | End-to-end, Bench | M4 (out of scope) | not implemented | 0/0 |  |
| AC-23 | The JSON view highlights, collapses and wraps at 120 | Component | M4 (out of scope) | not implemented | 0/0 |  |
| AC-24 | The stale indicator appears between 2 s and 3 s after the stream stops, and clears on recovery | End-to-end | M4 (out of scope) | not implemented | 0/0 |  |
| AC-25 | With 10,000 blocks at 95 percent, no long task exceeds 1 s and a filter responds in 100 ms or less | Bench | M5 (out of scope) | not implemented | 0/0 |  |
| AC-26 | Each block type renders with a distinct color and an icon with label, and the page has no critical accessibility violation | End-to-end | M4 (out of scope) | not implemented | 0/0 |  |
| AC-27 | The startup budget lists every always-on block of the golden session with the right sizes | End-to-end | M4 (out of scope) | not implemented | 0/0 |  |
| AC-28 | kcv doctor reports unknown types and missing fields for the drift fixture and prints no content | Integration | M1 (out of scope) | not implemented | 0/0 |  |
| AC-29 | The activity feed shows pass, fail and denied tool calls, a skill load, a steering inclusion and a sub-agent run for the golden session | End-to-end | M4 (out of scope) | not implemented | 0/0 |  |
| AC-30 | Type check, lint and the dependency rule (src/core imports neither src/server nor src/web) pass | Static | M0 | passed | 3/3 | [vitest.json](vitest.json) |

## Counts

- Tests total: 3
- Tests failed: 0
- Tests without a criterion id: 0
