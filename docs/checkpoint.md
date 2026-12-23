# Checkpoint

Updated: 2026-12-23 23:35 UTC. Read this first when you resume. Then read `docs/tasks.md` and `docs/decisions.md`, and run `npm run verify`.

## State

- M0 to M5 are done. Every task in `docs/tasks.md` is ticked except T5.6, which the owner does.
- `npm run verify` exits 0. All 30 acceptance criteria pass, with 164 tests and 0 failures. `evidence/summary.md` has one row per criterion.
- Branches are stacked in order and pushed: `main`, then `feat/m0-foundations`, `feat/m1-read-path`, `feat/m2-context-model`, `feat/m3-server`, `feat/m4-ui`, `feat/m5-release`. The current branch is `feat/m5-release`. Tag `v0.1.0` is local only (D-54).
- There is one Conventional Commit per task. All git commands run in the `my-git-workspace` container at `/workspace/repos/kirocli-context-viewer`.

## Next step

PR #1 (M0) is merged. PRs #2 to #6 are open, green and stacked: #2 targets `main`, and each later PR targets the branch before it. The repository allows rebase merges only and deletes a head branch after its merge (D-55).

Merge each PR in this order:

1. Merge PR #2 with "Rebase and merge". GitHub deletes its branch and retargets PR #3 to `main`.
2. In the container, run `git fetch origin`, then `git rebase origin/main feat/m2-context-model`.
3. Push with `git push --force-with-lease origin feat/m2-context-model`.
4. Wait for CI to pass, then merge PR #3. Repeat steps 2 to 4 for M3, M4 and M5 (D-56).

Hold PR #6 (M5) until the owner's review, T5.6. Then move the tag `v0.1.0` to the merged M5 commit on `main` and push it.

## Where things are

| Area | Path |
|---|---|
| Spec, plan, tasks | `docs/spec.md`, `docs/plan.md`, `docs/tasks.md` |
| Reducer contract (part of the spec) | `docs/ledger-contract.md` |
| Decisions D-01 to D-52 | `docs/decisions.md` (the copy in `~/projects/kirocli-context-viewer/docs/` is a symlink) |
| Store field names (the only place) | `src/core/adapter/kiro3.ts`, `session.ts`, `content.ts` |
| Ledger reducer and view | `src/core/ledger/ledger.ts` |
| Server | `src/server/app.ts`, `registry.ts`, `guards.ts` |
| UI | `src/web/` |
| Fixtures, golden files, lock | `fixtures/defs/`, `fixtures/golden/`, `fixtures/LOCK.sha256` |
| Gate | `scripts/verify.mjs`, `scripts/criteria.json`, `scripts/lock.mjs` |
| Evidence | `evidence/summary.md`, `evidence/bench/`, `evidence/exposure.md` |
| Real-store report (never commit) | `evidence/doctor.md` |

## Key decisions

- D-01 to D-06 are the owner's answers, and they replace spec section 14.
- D-08: `docs/ledger-contract.md` settles the spec choices that decide golden values.
- D-25: the golden author's 13 judgment calls in `fixtures/golden/QUESTIONS.md` are accepted.
- D-28: `reduce()` updates the state in place, so one event costs O(1). `view()` is a pure function of that state.
- D-30: real-store difference. Skill loads are marked by `_meta.kiro.disclosedContext.type: skill` on any tool, not only on `disclose_context`.
- D-31: after about 30 turns, kiro-cli trims history without a marker on disk. The viewer marks the category over-counted.
- D-38: access control is the loopback bind plus the Host, Sec-Fetch-Site and Origin guards. There is no login.

## Lessons learnt

- fast-check 5 returns a promise from `fc.assert`. An unawaited assert passes every test. A lint rule now requires `await` (D-35).
- Discovery accepts only hex session ids. A generated id with non-hex characters was silently not listed (fixed in `scripts/gen-large.ts`).
- Playwright 1.66 needs `chromium_headless_shell-1260`. Run `npx playwright install chromium` once per host.
- To check the build, clone into `/workspace/tmp-…` in the container and build it on the host. Do not pipe tar through `docker exec`.
- Never put local store counts in committed files. They go in `evidence/doctor.md` only (D-50).
- Subagent pattern that worked: give each agent the task, the criterion ids, the files to read and an exclusive list of files it owns. Then check its test output before you accept the result.

## Subagent use so far

| Work | Model | Result |
|---|---|---|
| Golden files (T0.5), kept apart from the reducer | Sonnet 5.5 | 9 golden files, 13 questions, accepted |
| Verify gate and CI (T0.2, T0.6) | Sonnet 5.5 | in use |
| Discovery and liveness, tailer, redaction (T1.1 to T1.3, T3.4) | Sonnet 5.5, 3 agents in parallel | in use, one test fixed |
| UI: list and ranking, drill-down and JSON view, feed and turns (T4.4 to T4.9) | Sonnet 5.5, 3 agents in parallel | in use |
| Reducer, server, benches, README | lead agent (Opus 5.5) | in use |
