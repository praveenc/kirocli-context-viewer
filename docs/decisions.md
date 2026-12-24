# Decisions

One line per decision. Newest last. "Owner" entries replace spec section 14.

## Owner decisions (2026-12-23)

- D-01 Owner. Numbers: every figure kiro-cli writes to the session files is accurate and is labeled `reported`: the context percentage, the window size, the category character counts, the credits, `window.sizeTokens` and `tokensBefore` on a compaction tombstone. Derived totals and estimated per-block tokens with visible provenance are accepted. A token count that kiro-cli writes for an item replaces the derived or estimated value.
- D-02 Owner. Credits matter as much as context size. Session credits (main, delegated, auxiliary) and the credits of each turn are in the main live view, not behind a drill-down.
- D-03 Owner. Engine: V3 sessions only. The adapter seam for the legacy store stays. Nothing is built behind it.
- D-04 Owner. Anyone on the team can run the tool, so install and start must work from the README alone. Agent contributors are the main users. Milestone M6 is not approved.
- D-05 Owner. Hosts are single-user. The README states this assumption.
- D-06 Owner. `context/` is local reference material and is in `.gitignore` before the first commit. No code, test or committed file needs it at build time or run time. Internal agent names and host measurements from it are not copied into committed files.

## Build decisions

- D-07 The repository at `~/dev/active/github/docker-github/repos/kirocli-context-viewer` holds the canonical `docs/`. `~/projects/kirocli-context-viewer/docs/decisions.md` is a symlink to this file. The owner's original docs in `~/projects` stay unchanged.
- D-08 The spec has ambiguities that decide golden values (block ids, category mapping, rescaling between anchors, eviction ranges, turn numbering, golden format). `docs/ledger-contract.md` settles them. It is part of the spec. The golden author and the reducer author both read it.
- D-09 `.npmrc` pins the public npm registry so the lockfile holds no internal registry URL and CI can install.
- D-10 Counted characters are UTF-16 code units (`String.length`), the same unit for every block.
- D-11 Character provenance: `reported` when kiro-cli wrote the number; `derived` when the viewer computed it from file content (string lengths, the R-4 formula, remainders).
- D-12 `tool_load` results map to the `toolIO` category. The store does not say whether loaded schemas count as `toolSpecs`. `kcv doctor` residuals will show it.
- D-13 Evicted blocks keep their characters and take 0 tokens and 0 percent.
- D-14 Sub-agent blocks use the fixed ratio 2.6 characters per token, because a child has no anchor (R-9). Their `pctOfWindow` is 0 and the UI hides it.
- D-15 Between two `contextUsage` values, a new block adds its raw estimate to the ledger total. R-10 holds at each anchor, which is when the spec requires it.
- D-16 A summarization tombstone makes the usage percentage unknown until the first `contextUsage` after it that is not the placeholder 20.
- D-17 A checkpoint revert evicts every non-always-on block from the line named by `effectiveFromMessageId` (inclusive) to the tombstone. A compaction evicts Conversation and Tool I/O blocks before that line, as R-8 says.
- D-18 Spec section 14 in the committed `docs/spec.md` points to this file. The rest of the owner's docs are committed as written.
- D-19 `package.json` has no run-time `dependencies`. React, Vite and the virtualizer are development dependencies, because the UI ships as a prebuilt bundle in `dist/web`.
- D-20 TypeScript stays on 6.0: typescript-eslint 8.77 supports TypeScript below 6.1.
- D-21 Discovery skips a session folder that has no `messages.jsonl` (no trace to show) and skips `sessions/cli/` (D-03).
- D-22 Fixture `f10-large` is generated into `tmp/` on demand (`npm run fixtures:large`). It is not committed, because one file is 50 MB.
- D-23 Fixture `f09-secrets` uses AWS's published example key pair (`AKIAIOSFODNN7EXAMPLE`); every other secret is invented.
- D-24 The sensitive-file gate flags `fixtures/defs/f09-secrets.ts` and `fixtures/secrets.json` by name. They hold invented values and AWS example values that plan section 4.3 requires for f09. They are committed. `grep -rE "AKIA[0-9A-Z]{16}" fixtures` matches only the example key.
- D-25 The 13 judgment calls in `fixtures/golden/QUESTIONS.md` were reviewed against the spec and the contract on 2026-12-23. None contradicts the spec. All are accepted as written and are part of the contract.
- D-26 The f02 fixture note says the approval wait is 3,000 ms. The timestamps give 3,200 ms, and the golden file uses 3,200 ms (contract section 11). The note is wrong; the fixture stays locked.
- D-27 The raw test reports (`vitest.json`, `junit.xml`, `playwright.json`) hold absolute local paths. They stay out of commits and travel as the CI artifact. `evidence/summary.md`, `summary.json` and `bench/*.json` are committed.
- D-28 The reducer `reduce(state, event)` updates a state object that the caller owns and returns it, so one event costs O(1). `view(state)` is a pure function of that state and computes the displayed tokens. Copying the state per event would cost O(n) per event, too slow for 50,000 blocks.
- D-29 The ledger, the manifest and the estimator landed with T1.5, because AC-06 compares blocks. The M2 tasks add their criterion tests and the remaining behavior (manifest reload, invariant tests, doctor part 2).
- D-30 Real store, kiro-cli 3.14: skill loads also arrive through tools other than `disclose_context`; the store marks them with `_meta.kiro.disclosedContext.type: skill`. The adapter treats any tool call with that marker as a skill load. With this rule the `skills` category reconciles closely in `kcv doctor`; without it the viewer counted no skill characters.
- D-31 Real store: in sessions past about 30 turns the viewer counts more `history` characters than kiro-cli reports, with no tombstone. In shorter sessions the counts agree closely. kiro-cli removes history from the window without a marker on disk. The viewer keeps kiro-cli's totals (R-3 scales the blocks down) and flags the category as over-counted. No change to the reducer.
- D-32 Liveness: a session is live when a lease or `.lock` pid is alive and `messages.jsonl` changed in the last 10 minutes; recent when only the mtime is fresh; else idle.
- D-33 The child tool status `missing` and the child `turnIndex` come from the parent at view time, because a child file can be read before the parent's start or complete line.
- D-34 Token differences below 1e-6 are floating-point noise: they do not create `unattributed:since-anchor`.
- D-35 fast-check 5 returns a promise from `fc.assert`. An unawaited assert passes every test. Every property test awaits it, and a lint rule rejects an unawaited `fc.assert`. A mutation run (tolerance set to -1) confirmed that the AC-09 properties fail when the invariant breaks.
- D-36 A new user type is matched before every built-in type, so it can specialize a built-in match. A user entry with a built-in id overrides only the fields it names.
- D-37 The user manifest is polled every 1 s. A change that fails validation keeps the built-in manifest and reports the reason; it does not keep the previous user manifest.
- D-38 Access control is the loopback bind plus the Host, Sec-Fetch-Site and Origin guards, on a single-user host (D-05). The tool adds no login or token: a secret it minted itself would be invented authentication. Remote viewing uses an SSH local port forward.
- D-39 A stream follower stops 10 s after its last client leaves, so a page reload does not reload a large session.
- D-40 The first load reads the trace in 4 MB chunks and sends `progress` events between chunks (NFR-P4). The tailer then starts at the byte offset and line index where the load ended.
- D-41 A delta carries changed turns, activity items, usage points and sub-ledger summaries by key; the client merges them. Blocks travel whole in `added` and `updated`.
- D-42 Spill files have a route of their own, `GET /api/sessions/:id/spill/:name`, which serves a name only when it is in the `tool-outputs/` listing, redacted, at most 4 MB.
- D-43 The UI uses hash routes (`/#/s/<id>`), so the server serves one page and maps no request path to a file.
- D-44 Withdrawn (review finding 2): the claim that the current always-on sizes equal the first anchor's was false, because every breakdown rescales them. See D-57.
- D-45 A new route, `GET /api/sessions/:id/preview`, gives the R-6 preview: the always-on split of the newest earlier session with the same agent and workspace (at most 5 candidates of at most 64 MB), every value labeled estimated.
- D-46 The accessibility gate fails on critical and serious axe violations, which is stricter than AC-26 asks.
- D-47 The scope filter of the block list opens that sub-agent run's stream and lists its blocks; the run's drawer opens with it.
- D-48 Bench results (T5.1, this host, Node 24): stream latency p95 12.6 ms; 256 KB drill-down p95 62.5 ms including the content request; filter p95 16.8 ms at 10,000 and 50,000 blocks; longest task 257 ms; 50 MB first load 841 ms with progress states. The browser benches run in `npm run verify` and write `evidence/bench/`.
- D-49 `npm install` builds the tool through the `prepare` script, so the README needs no separate build step. `npm start --` runs the built CLI without `npm link`.
- D-50 T5.5: `kcv doctor` ran on the local store and found no unknown event types, no missing fields and no malformed lines, and the R-4 formula held within 2 characters in all but one check. The counts stay in `evidence/doctor.md`, which is not committed.
- D-51 T5.7: `npm pack` gives a 41-file package; a global install from it starts `kcv` and serves the built UI. Tag `v0.1.0` is set locally on the release branch and is not pushed; the owner moves it after T5.6 if the review changes anything.
- D-52 The README screenshot is taken from fixture f02, which holds only invented content.
- D-53 CI scopes `npm run verify` by branch: `feat/mN-*` runs `--through MN`, every other branch requires all 30 criteria. Without this, the M0 to M4 pull requests could never be green. The fix is a commit on M0; the later branches were rebased onto it before the first push, so no published history changed.
- D-54 The tag `v0.1.0` stays local until the owner's review (T5.6), as D-51 says.
- D-55 PR #1 landed as a merge commit. M1 to M5 were then rebased onto `main` (file trees unchanged) and force-pushed with a lease, at the owner's request. The repository now allows rebase merges only and deletes a head branch after its merge, so GitHub retargets the next PR to `main`.
- D-56 GitHub's "Rebase and merge" writes new commit ids. After each merge, rebase the next branch onto `main` (git drops the commits already applied) and force-push it with a lease before you merge it.
- D-57 The ledger copies the in-window always-on blocks once, at the first anchor after the always-on split: the first `session_start` that has a breakdown before it, or the first breakdown after a `session_start`. The startup budget shows that copy and says which turn it is from. Before the copy exists, the panel shows the current blocks and the R-6 preview.
- D-58 Review finding 3: every data number in the main view carries a provenance tag (NFR-R1). The headline percentage is `reported` when kiro-cli wrote it (D-01) and `estimated` while `usageKnown` is false. Narrow cells use a 3-letter tag (rep, der, est) with the full word in the title and for screen readers.
- D-59 Review note: a `contextBreakdown` without `window.usagePercentage` counts the missing field `usage_summary.contextBreakdown.window.usagePercentage` and takes the last `contextUsage` value, which kiro-cli writes equal to it. With no value at all, the breakdown does not anchor tokens. Before this it read as 0 percent used.
- D-60 Review note: stream event ids are `<incarnation>.<seq>`. The incarnation is 12 random hex digits, new on every ledger rebuild and server start. A `Last-Event-ID` from another incarnation gets a snapshot, never deltas.
- D-61 Session list redesign (owner request). With no session open, the list fills the page; with a session open, it is a dialog that keeps its filters (in memory only, never stored). Filters: search words over title, id, agent, model and folder; agent, folder and time range selects; a state toggle; facet counts against the other filters. A session with no context figure and no credits counts as having no model request and is hidden by default. Column headings sort.
- D-62 Owner request: the session list sorts by launch time by default, the session launched last first. Launch time is the session's `createdAt`, or its last activity when kiro-cli wrote none. This replaces "live ones first" in FR-1. A Started column shows the launch time next to Updated.
- D-63 Owner request: a switch in the context-window panel shows counts as full digits (default) or with k and M (one decimal, trailing .0 dropped). It applies to token and character counts only; percentages and credits keep their format. The choice is a display preference in `localStorage` (`kcv.numberStyle`), which holds no session content, so C-3 still holds.
- D-64 Owner request: the title in the top bar has a home icon and, with a session open, returns to the session list (it closes the stream and clears the route). The context-window panel shows the session's credits so far (reported), the same total as the top bar.
- D-65 Owner report: `npm link` put nothing on the PATH on macOS (the npm global bin folder was not on the PATH). The README now leads with `npm start` and gives `kcv` via `npm link` as an optional step, with a PATH fix.
- D-66 Owner request: the timeline shows the credits of each model request as a bar strip under the usage line, tagged derived. kiro-cli 3.14 writes a cumulative `creditSplit` right before every `contextUsage` (checked on the local store), so a request costs the rise of `creditSplit.main` since the previous point. On a local session the request credits add up to the `promptTurnSummaries` credits of every turn. Delegated and auxiliary credits are not split by request. The locked fixtures write the split after the last request, so a trailing split goes to the turn's last request.
- D-67 Owner report: the block filter pickers (Type, Group, Status, Turn) could all be open at once and overlap. They now share one `<details name>`, so opening one closes the others; a script does the same for browsers without that support. A click outside the bar or Escape closes the open picker, and Escape returns focus to its button.
- D-68 Layout fix (#13, #14): a compact provenance tag is the containing block of its hidden full word (`.prov { position: relative }`), so the word stays inside the table scroll box and the page does not scroll sideways. In the one-column layout (1100 px and below) the column is `minmax(0, 1fr)`, so the block table scrolls inside its panel instead of widening every panel. At 1024 px the session table scrolls inside the list; the cue for hidden columns is #21.
- D-69 Layout fix (#15): in the one-column layout the columns get `min-height: auto`. With `min-height: 0`, the grid rows of `.main` shrank to the window height and the panels drew over each other. The Blocks panel gets a fixed height there (`max(480px, 70vh)`), so its rows scroll inside it and the list stays virtual.
- D-70 Layout fix (#16): the type badge in a legend item is limited to the width of its name cell (`max-width: 100%`), so a long name ends with an ellipsis before the count. The button title keeps the full name. `display: flex` on the cell also fixed it but made each legend row 1 px shorter, so it was not used.
