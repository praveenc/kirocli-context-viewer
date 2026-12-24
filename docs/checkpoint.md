# Checkpoint

Updated: 2026-12-24 15:55 UTC. Read this first when you resume. Then read `docs/tasks.md` and `docs/decisions.md`, and run `npm run verify`.

## State

Released `v0.2.0` (tag on ad48507, GitHub release published). `v0.1.0` is on 49d5f5c (M0 to M5, PRs #1 to #6).

- 0.2.0 adds owner requests after the release, PRs #7 to #11: README rewrite, session list redesign and launch-time sort (D-61, D-62), k/M counts, home button and credits so far (D-63 to D-65), credits per model request in the timeline (D-66), and the README split into `docs/guide.md` with screenshots in `docs/images/`.
- `npm run verify` exits 0 with all 30 criteria, 196 tests.
- `main` is the only branch. Rebase merges only; head branches are deleted after merge (D-55). The ruleset `main-only` blocks deletion and force pushes to `main`.

## Next step

None in scope. M6 (findings rules, FR-17) is not approved. A later change goes on a new `(feat|fix|refactor)/<name>` branch with a PR to `main`. To refresh the screenshots, write a temporary `tests/e2e/zz-shots.spec.ts` that saves to `docs/images/`, run it, then delete it.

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
- A test that compares map keys for duplicates can never fail. Compare per-event lists (turns, activity, line counts) with a fresh load instead.
- Subagent pattern that worked: give each agent the task, the criterion ids, the files to read and an exclusive list of files it owns. Then check its test output before you accept the result.

- kiro-cli 3.14 writes a cumulative `creditSplit` right before each `contextUsage`, so request credits are the rise of `main` between points. The locked fixtures put the split after the last request, so the ledger also settles a trailing split at `usage_summary` (D-66).
- `npm run verify` rewrites `evidence/`; commit the refreshed evidence with the change, as earlier PRs did.
- Wrap every background server test in `timeout` and stop it by PID. `kill %N` does nothing in a non-interactive shell, and a live child holds the tool's output pipe open.

## Subagent use so far

| Work | Model | Result |
|---|---|---|
| Golden files (T0.5), kept apart from the reducer | Sonnet 5.5 | 9 golden files, 13 questions, accepted |
| Verify gate and CI (T0.2, T0.6) | Sonnet 5.5 | in use |
| Discovery and liveness, tailer, redaction (T1.1 to T1.3, T3.4) | Sonnet 5.5, 3 agents in parallel | in use, one test fixed |
| UI: list and ranking, drill-down and JSON view, feed and turns (T4.4 to T4.9) | Sonnet 5.5, 3 agents in parallel | in use |
| Reducer, server, benches, README | lead agent (Opus 5.5) | in use |
