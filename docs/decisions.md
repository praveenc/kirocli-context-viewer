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
