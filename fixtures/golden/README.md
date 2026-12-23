# Golden files

One file per fixture: `fixtures/golden/<fixture>.json`, in the format of `docs/ledger-contract.md` section 13.

## How the values were derived

- Inputs were `docs/spec.md` sections 6-8, `docs/ledger-contract.md` (wins on conflict), `docs/decisions.md` and the fixture files only. Nothing under `src/` (except `src/core/types.ts` for field names), `context/` or `tests/` was read.
- A throwaway Node script (`tmp/golden-work/gen.mjs`, git-ignored) applied the contract rules line by line over `messages.jsonl` and each child file. It reads byte offsets (block ids), `String.length` (chars) and does the arithmetic of sections 8.1 to 8.4. It is not an implementation of the reducer and lives outside `src/`.
- Tokens and percentages are rounded to 6 decimals after the full-precision computation. `pctOfWindow = tokens / sizeTokens * 100`, `pctOfUsed = tokens / usedTokens * 100`.
- A checkpoint `{line: N}` is the state after processing line N of `messages.jsonl` (a prefix of the main file). Child files are always complete, so child status and `subLedgers` are end-state only. Statuses such as `pending` versus `missing` depend on the main-file prefix: for example the `read_file` call in f02 is `pending` at the turn 2 checkpoints and `missing` at `end`.
- `unattributed:since-anchor` and `unattributed:always-on` are derived from the current state (8.2); they appear in a checkpoint only when their condition holds at that line.
- `blocks` lists evicted blocks too (`inWindow: false`, 0 tokens, chars kept).
- `meta` carries only `tool`, `server`, `skill`, `agent`, `subExecutionId`, `eventType`.
- `activity` items carry only the fields named in contract section 12 (no `line`); they are in file order.
- Ambiguous cases are listed in `QUESTIONS.md`; the most literal reading was used.

## Self-checks run on the files

- For every checkpoint with `usageKnown: true`, the sum of `pctOfWindow` over in-window main blocks equals `usagePercentage` within 0.0001, with one exception class: checkpoints that still hold fresh blocks (made on or after the last usage line, contract 8.2 "Fresh blocks always show raw"). These are f06 `end` (2 fresh blocks, sum 11.20623 vs 11.2) and f07 `end` (2 fresh blocks, 1.403539 vs 1.4). `window.usedTokens` is T in both, as contract 8.3 says.
- At every checkpoint that sits on a breakdown anchor (f01 end, f03 end, f04 end, f05 end, f08 line 25 and end) the per-category token sums equal `chars / totalChars * T` (R-2) within 0.01.
- When `usageKnown` is false (f04 lines 26 and 28, f06 line 6) the sum of block tokens equals `usedTokens`.

## Checkpoints (0-based line index in `messages.jsonl`)

| Fixture | Checkpoint `after` | Follows the line |
|---|---|---|
| f01-single-turn | end | (whole file, 13 lines) |
| f02-tools | 33 | `contextUsage` 4.3 (`ctx-012`), turn 2 |
| f02-tools | 38 | `contextUsage` 4.6 (`ctx-014`), turn 2 |
| f02-tools | end | whole file |
| f03-subagent | end | whole file, plus both child files |
| f04-compaction | 26 | summarization tombstone |
| f04-compaction | 28 | placeholder `contextUsage` 20 |
| f04-compaction | 30 | `contextUsage` 9.5 |
| f04-compaction | end | whole file |
| f05-revert | 24 | `checkpoint_revert` tombstone |
| f05-revert | 29 | first `contextUsage` of turn 3 (1.6, `ctx-014`) |
| f05-revert | end | whole file |
| f06-first-turn | 6 | `t1-result`, the line just before the first `contextUsage` |
| f06-first-turn | 7 | `contextUsage` 11.2 |
| f06-first-turn | end | whole file (10 lines) |
| f07-drift | end | whole file; the trailing fragment without newline is not a line |
| f08-switch | 25 | turn 3 `usage_summary` (before the second `session_start` at line 28) |
| f08-switch | end | whole file |
| f09-secrets | end | whole file |
