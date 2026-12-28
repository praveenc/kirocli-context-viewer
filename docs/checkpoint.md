# Checkpoint

Updated: 2026-12-28. Read this first when you resume. Then read `docs/decisions.md` (D-61 onwards for the post-release work) and run the local checks in `AGENTS.md`.

## State

- **Released:** `v0.4.0`: everything on `main` up to PR #128, with the landing page (PR #120, D-143), the README translations (PR #118, D-142), the new layout of the context chart (PR #125, D-144) and the fixes for #121 to #123 (PRs #126 to #128, D-145 to D-147). `v0.3.0`: everything on `main` up to PR #115, with both dashboard redesigns (PRs #84 and #114), the project-review and audit fixes and the CI work. `v0.2.2` (PRs #31 and #32: the AC-22 limit is 130 ms on the CI runner, and the spec says so). `v0.2.1` is on bce02f1: PR #12 and the layout fixes, PRs #22 to #30. `v0.2.0` is on ad48507. `v0.1.0` is on 49d5f5c (M0 to M5, PRs #1 to #6).
- **On `main` after v0.4.0:** nothing yet. T6.1 (M6 findings rules) waits for owner approval.
- **Layout bugs #13 to #21:** all fixed and closed, one PR per issue (one pair), merged in order:

| Issue | PR | State | Test (now in tests/e2e/layout-*.spec.ts) | Decision |
|---|---|---|---|---|
| Release 0.2.1 | #30 | merged | AC-26 no sideways page scroll, overlapping boxes or spilled text | D-76 |
| #13, #14 | #22 | merged | AC-07 page does not scroll sideways; AC-20 panels fit at 1024 | D-68 |
| #15 | #23 | merged | AC-20 no two panels overlap at 1024 | D-69 |
| #16 | #24 | merged | AC-26 legend names do not overlap counts (adds 1320, 1760 px) | D-70 |
| #17 | #25 | merged | AC-26 type icons keep their width | D-71 |
| #18 | #26 | merged | AC-20 Open run button does not cover the title | D-72 |
| #19 | #27 | merged | AC-20 every picker option can be seen and clicked | D-73 |
| #20 | #28 | merged | AC-12 every turn label is complete | D-74 |
| #21 | #29 | merged | AC-12 a wide table shows a shadow at the hidden side | D-75 |
- `npm run verify` checks all 30 criteria.
- `main` is the only branch. Rebase merges only, and head branches are deleted after merge (D-55). The ruleset `main-only` blocks deletion and force pushes to `main`.

### Work done after v0.1.0

| PR | Change | Decision |
|---|---|---|
| #7 | README: badges, numbered install and start steps | none |
| #8 | Session list redesign: full page or dialog, search, agent, folder, time and state filters, facet counts, column sort | D-61 |
| #9 | Default sort by launch time (`createdAt`), the session launched last first | D-62 |
| #10 | k/M count switch, home button, credits so far in the window panel, README leads with `npm start` | D-63 to D-65 |
| #11 | Credits per model request in the timeline, README split into `docs/guide.md`, screenshots in `docs/images/`, version 0.2.0 | D-66 |
| #12 | Block filter pickers: one open at a time, outside click and Escape close it | D-67 |

## Next step

Dashboard v2 (owner request, 27 December): merged in PR #114, decisions D-131 to D-140. The data model, the page, the browser tests, the spec, the guide and the screenshots are done. The routes and stream fields that the page no longer reads are removed (PR #115, D-141). The pure logic is in `src/core/ledger/moment.ts` and `findings.ts`, the state of the page as of one request in `src/web/lib/moment.tsx`, and the navigation in `src/web/lib/nav.ts`.

Dashboard redesign (owner request, 25 December): merged in PR #84, decisions D-105 to D-112. New files: `src/core/ledger/consumers.ts`, `src/core/sections.ts`, `src/core/hash.ts`, `src/server/components.ts`, `src/web/lib/chart.ts`, `src/web/lib/finding.ts` and the components of the dashboard and the inspector. The test session with failures, hooks, an MCP server and a long output is `tests/helpers/sample-session.ts`. The owner checked it on real sessions.

Dashboard follow-up (owner request, 25 December): units k, M and raw, version in the footer, "Block type" first, clearer token figures, and Replay in the context chart. Branch `feat/dashboard-units-replay`, decisions D-113 to D-117.

Owner bug report (25 December): the Blocks panel was cut off on short windows. Fixed in PR #82 (issue #81, D-104).

Owner request (25 December):
1. #65: limit 4 s for a 40 MB session with no compaction, then fix it. Branch `fix/quadratic-load`.
2. CI 2x faster, aim 4x. One PR per win, description starts with "CI Win", then: the measured change ("2m22s -> 1m10s (x% reduction)"), the 30-day saving in runner hours and cost, and the risk (high, medium, low). Baseline (run 51674105581): job 2m22s; steps: setup and npm ci 13 s, playwright install 25 s, verify 100 s (tsc 3, eslint 2, vitest 17, build 1.5, playwright 76). Slowest e2e file: layout.spec.ts 36 s (one test loops 4 widths). Slowest vitest file: preview.test.ts 11.6 s (40 MB load, the #65 cost). Playwright config: workers 1, fullyParallel false.
   Planned wins: cache the Playwright browser; parallel Playwright workers with the benches in a serial project after the rest; split the gate into parallel jobs (static, unit, e2e) with a gate job that maps the reports to criteria (`scripts/verify.mjs` modes); keep local `npm run verify` the same.
   Done: #65 fixed in PR #77 (D-100, 40 MB no-compaction load 9.0 s -> 0.47 s). CI Win PR #78 (Playwright browser cache, concurrency, timeouts): 2m29s -> 2m02s. CI Win PR #79 (parallel jobs: static, unit, e2e x4 shards, timing, gate `verify` that runs `verify.mjs --collect`): 2m02s -> 1m11s. Parallel Playwright workers on one runner gave no gain (CPU bound, each test 3.7x slower). CI Win PR #80 (balanced shards, node_modules cache, static in the unit job): 1m11s -> 1m01s. Total 2m29s -> about 1m (2.4x). D-101 to D-103. 4x (37 s) is not reached: the fixed overhead (runner start, per-job setup, gate) is about 30 s. Helpers: `tmp/tools/jobtime.sh <run> [attempt]` prints job and step times; `tmp/tools/merge.sh` now reads check buckets.
3. Dependabot PRs #74 to #76 (actions v4 -> v7): explained to the owner, all safe; they conflict after the CI PRs and Dependabot rebases them. Merge order #75, #76, #74. Not merged without the owner.

Progress on the review fixes (branch names `fix/`, `feat/` or `refactor/` only; one PR each, rebase merge, `tmp/tools/merge.sh <pr> <next-branch>` waits for CI, merges and starts the next branch):

| Issue | PR | State | Test | Decision |
|---|---|---|---|---|
| #33 | #52 | merged | AC-13 manifest change reaches an open view (tests/e2e/manifest.spec.ts) | D-80 |
| #34 | #53 | merged | AC-15 spill file written after the session opens gets its link | D-81 |
| #35 | #54 | merged | AC-18 a session with no stream client closes after the grace period | D-82 |
| #36 | #55 | merged | AC-10 manifest change during the first load equals a fresh load | D-83 |
| #37 | #56 | merged | AC-16 each command rejects the other command's flags | D-84 |
| #38 | #57 | merged | AC-30 static: tests write evidence only through writeEvidence | D-85 |
| #39 | #58 | merged | AC-12 a counted request number is tagged derived | D-86 |
| #40 | #59 | merged | AC-30 static: no unused exports, no unused CSS classes | D-87 |
| #41 | #60 | merged | AC-30 static: one session id pattern, one provenance helper | D-88 |
| #42 | #61 | merged | AC-01 heartbeat lists nothing; AC-12 one-pass tool counts | D-89 |
| #43 | #62 | merged | AC-30 static: spec routes, AC ids in test names, stale wording | D-90 |
| #44 | #63 | merged | AC-07 window size provenance (unit) | D-91 |
| #45 | #64 | merged | AC-27 preview cache, heartbeats during a 40 MB preview, chunked read equals whole read | D-92 |
| #46 | #66 | merged | AC-13 docs manifest examples match a fixture; removed keys rejected | D-93 |
| #47 | #67 | merged | AC-11 sub-agent summary uses the weakest tag of its rows | D-94 |
| #48 | #68 | merged | AC-16 bind check on macOS (lsof); `verify-macos.yml` after merge, not on PRs | D-95 |
| #49 | #69 | merged | AC-28 top bar shows kcv version and checked Kiro CLI version | D-96 |
| #70 | #71 | merged | AC-30 static: no Control+A, no case-only twins of fixture paths | D-97 |
| #50 | #72 | merged | AC-21 k/M switch redraws without a remount | D-98 |
| #51 | #73 | merged | AC-30 static: every action pinned by SHA; Dependabot for actions | D-99 |
| macOS AC-22 | | watch | 133.9 ms once on c4dca10 (CI limit 130 ms); passed on 0b8b292 and 417c020 | |
| #65 | #77 | merged | found while fixing #45: quadratic load with no compaction | D-100 |

The layout bugs #13 to #21 are fixed (the table with causes is below) and released in v0.2.1.

AC-22 on CI: the bench limit is 130 ms on GitHub Actions and 100 ms elsewhere (D-77, PR #31). The spec and `scripts/criteria.json` state both limits (D-78, PR #32).

### Layout bugs (issues #13 to #21): fixed and released in v0.2.1

Found by a scripted audit plus a screenshot review, at 1024, 1280, 1440 and 1920 px on the fixture sessions. Each issue has steps, expected and actual results, the likely cause with file and line, and acceptance checks.

| Issue | Bug | Likely cause |
|---|---|---|
| #13 | The page scrolls sideways at every width (166 px at 1440) | `.sr-only` spans of compact `Prov` tags are `position: absolute` and escape the table scroll containers |
| #14 | At 1100 px and below, the layout is wider than the window | `.main { grid-template-columns: 1fr }` in the narrow query grows to `.rows-wrap { min-width: 1020px }`; use `minmax(0, 1fr)` |
| #15 | At 1100 px and below, panels collapse and overlap | flex sizing of `.col` and `.panel` in the narrow layout |
| #16 | Long legend names overlap their counts | `.legend-item .grow` has no ellipsis |
| #17 | Type icon drawn over long titles in Largest consumers | `.type-icon` has no `flex: none` |
| #18 | "Open run" button covers sub-agent row titles | title text in `.row .title` cannot shrink |
| #19 | Filter picker lists cut off by the Blocks panel | `overflow: hidden` on `.panel.grow .panel-body` and `.col-main` |
| #20 | Last turn label cut off in Context over time | label anchored `start` at the right edge (`Timeline.tsx:116`) |
| #21 | Turns and Startup budget hide columns with no visible cue | tables wider than the right column; overlay scrollbars hide the cue |

Audit material (git-ignored, local only):
- `tmp/audit/layout-audit.spec.ts`: the audit spec. Copy it to `tests/e2e/zz-audit.spec.ts` to run it. It writes `tmp/audit/findings.json` and screenshots `tmp/audit/<width>-<state>.png`. Its "float-offscreen" findings for virtual rows and closed pickers are noise.
- `tmp/issues/i01.md` to `i09.md`: the issue bodies, in the order #13 to #21.

## Where things are

| Area | Path |
|---|---|
| Spec, plan, tasks | `docs/spec.md`, `docs/plan.md`, `docs/tasks.md` |
| Reducer contract (part of the spec) | `docs/ledger-contract.md` |
| Decisions | `docs/decisions.md` |
| Store field names (the only place) | `src/core/adapter/kiro3.ts`, `session.ts`, `content.ts` |
| Ledger reducer and view | `src/core/ledger/ledger.ts` |
| Server | `src/server/app.ts`, `registry.ts`, `guards.ts` |
| UI | `src/web/` |
| Fixtures, golden files, lock | `fixtures/defs/`, `fixtures/golden/`, `fixtures/LOCK.sha256` |
| Gate | `scripts/verify.mjs`, `scripts/criteria.json`, `scripts/lock.mjs` |
| Evidence (not committed) | `evidence/` after a local run, or the `evidence` artifact of a CI run |
| Real-store report (never commit) | `evidence/doctor.md` |
| User guide (moved out of the README) | `docs/guide.md` |
| Screenshots (from fixtures and `tests/helpers/sample-session.ts`) | `docs/images/`; refresh with a temporary `tests/e2e/zz-shots.spec.ts` |
| Session list UI | `src/web/components/SessionBrowser.tsx`, `sessions.css`, `src/web/lib/sessions.ts` |
| Layout CSS | `src/web/styles.css` (tokens, light and dark), `src/web/components/dashboard.css`, `inspector.css`, `list.css`, `feed.css` |

## Key decisions

- D-01 to D-06 are the owner's answers, and they replace spec section 14.
- D-08: `docs/ledger-contract.md` settles the spec choices that decide golden values.
- D-25: the golden author's 13 judgment calls in `fixtures/golden/QUESTIONS.md` are accepted.
- D-28: `reduce()` updates the state in place, so one event costs O(1). `view()` is a pure function of that state.
- D-30: real-store difference. Skill loads are marked by `_meta.kiro.disclosedContext.type: skill` on any tool, not only on `disclose_context`.
- D-31: after about 30 turns, kiro-cli trims history without a marker on disk. The viewer marks the category over-counted.
- D-38: access control is the loopback bind plus the Host, Sec-Fetch-Site and Origin guards. There is no login.
- D-55, D-56: rebase merges only; rebase the next branch onto `main` after each merge.
- D-62: the session list sorts by launch time, not live-first.
- D-66: request credits are the rise of `creditSplit.main` between usage points, tagged derived.

## Lessons learnt

- Before/after screenshots: `tmp/tools/shots.sh <tag>` builds and writes `tmp/shots/<tag>/`; `tmp/tools/diff.sh <a> <b>` prints a pixel diff per image. Both copy a `zz-*.spec.ts` into `tests/e2e/` and remove it. Two runs of one build differ in a relative time ("5 s ago") and a 13 px strip in 1920-f02; that is noise.
- Do not run `git pull` before the PR merge has really happened: a failed CI skips the merge, and the stash then conflicts with main. Check the merge result first.
- A layout test that checks whether a user can reach content must scroll with `page.mouse.wheel`, not `scrollIntoView` or `scrollTop`: a script can scroll an `overflow: hidden` box and a user cannot (#19, #81). Chrome keeps the wheel on the box it started on, so scroll the outer box with the mouse over another panel first.
- Hosted macOS runners were not acquired on 3 tries (24 December). The macOS gate runs after merge (`verify-macos.yml`) so it does not block PRs.
- Gate the commit and PR steps on exit 0 of the local checks in `AGENTS.md`. On PR #63 a tsc failure in a new test still opened the PR, because the chain did not check the exit code.
- The AC-22 drill-down bench was near its 100 ms limit on the CI runner (up to 107.8 ms). CI now uses 130 ms (D-77). Locally it is 63 to 92 ms.

- fast-check 5 returns a promise from `fc.assert`. An unawaited assert passes every test. A lint rule now requires `await` (D-35).
- Discovery accepts only hex session ids. A generated id with non-hex characters was silently not listed (fixed in `scripts/gen-large.ts`).
- Playwright 1.66 needs `chromium_headless_shell-1260`. CI installs it. Do not install it on the owner's machine.
- To check the build, clone into a temporary folder in the container and build it on the host. Do not pipe tar through `docker exec`.
- Never put local store counts in committed files. They go in `evidence/doctor.md` only (D-50).
- A test that compares map keys for duplicates can never fail. Compare per-event lists (turns, activity, line counts) with a fresh load instead.
- Subagent pattern that worked: give each agent the task, the criterion ids, the files to read and an exclusive list of files it owns. Then check its test output before you accept the result.

- kiro-cli 3.14 writes a cumulative `creditSplit` right before each `contextUsage`, so request credits are the rise of `main` between points. The locked fixtures put the split after the last request, so the ledger also settles a trailing split at `usage_summary` (D-66).
- A layout check needs a real browser at several widths. The audit's DOM checks found the page-scroll and narrow-layout bugs; only screenshots found the icon, legend and button overlaps. Verify a subagent's screenshot claims by opening the images yourself.
- An `overflow` box clips an absolute child only when the box is in the child's containing-block chain. Hidden `.sr-only` text inside a scroll container can widen the page.
- Wrap every background server test in `timeout` and stop it by PID. `kill %N` does nothing in a non-interactive shell, and a live child holds the tool's output pipe open.

## Subagent use so far

| Work | Model | Result |
|---|---|---|
| Golden files (T0.5), kept apart from the reducer | Sonnet 5.5 | 9 golden files, 13 questions, accepted |
| Verify gate and CI (T0.2, T0.6) | Sonnet 5.5 | in use |
| Discovery and liveness, tailer, redaction (T1.1 to T1.3, T3.4) | Sonnet 5.5, 3 agents in parallel | in use, one test fixed |
| UI: list and ranking, drill-down and JSON view, feed and turns (T4.4 to T4.9) | Sonnet 5.5, 3 agents in parallel | in use |
| Reducer, server, benches, README | lead agent (Opus 5.5) | in use |
| Screenshot review for layout bugs (28 images) | Sonnet 5.5, read-only | 9 defects reported; 7 confirmed by the lead, 1 rejected (drawer over top bar is by design), 1 was a capture error |
