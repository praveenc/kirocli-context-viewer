# Questions and judgement calls

Each entry: fixture and line, the two readings, the one used. Line numbers are 0-based indexes into `messages.jsonl`.

1. **f08-switch, line 25 (breakdown after the first `session_start`): `kiroInstructions` chars.**
   Contract 4 says the block's chars come from the R-4 formula "after" the first `session_start`, and also says "a later breakdown updates its chars".
   (A) After the first `session_start` the formula value stays (2200) until the next `session_start`; the breakdown (1800) is only the reported total. The category is over-counted (residual reported 1800, counted 2200).
   (B) The later breakdown overwrites the chars with 1800.
   Used: A. At line 28 the formula gives 1800 and the residual disappears. This also affects the token provenance of that block at line 25: it is the only block of its category with F_c equal to its chars and no unattributed block, so `derived` by the literal parenthetical of 8.4.

2. **Residuals after a `session_start` re-run (f02 line 24, f03 line 16, f01 line 12, f04 line 12, f05 line 12, f08 lines 10 and 28).**
   8.1 says steps 1 to 5 run again on a `session_start`; step 6 (the residual record) is not named.
   (A) Residuals are recorded only at breakdowns. (B) They are re-recorded on the re-run.
   Used: A. Example: f02 residual for `kiroInstructions` stays `5000/5000` and `steering` `3150/600`, although the block holds 4998 chars and `unattributed:kiroInstructions` holds 2 and the steering blocks sum to 3000 after the `session_start`. The f03 steering residual is `1040/0` (the agent file arrives after the breakdown).

3. **f05-revert, line 24: `unattributed:toolIO` after the revert.**
   Contract 9 evicts "every block that is not always-on, from the line with id X to the tombstone". `unattributed:toolIO` (61 chars, from the line 21 breakdown) has no line.
   (A) It is outside the line range and stays in window with its anchored value. (B) Revert also removes or evicts it.
   Used: A. The anchored sum A therefore still holds its 30.39 tokens and `unattributed:since-anchor` takes the remaining T - A (1388.098278 tokens at line 24).

4. **f02-tools, turn 2: `approvalWaitMs`.**
   Fixture notes say "a 3,000 ms approval wait". Contract 11 says `interaction_resolved.timestamp - pending_interaction.timestamp`: 14:00:14.140 - 14:00:10.940 = 3200 ms.
   Used: 3200 (the contract rule).

5. **f07-drift, line 12 (envelope with no `payload`): chars of the `unknown` block.**
   `len(ser(payload))` with no payload: (A) 0, (B) 2 (`{}`, the contract's substitute value for a missing object).
   Used: B (2). Line 8 (payload without `type`) is `len(ser(payload))` = 23.

6. **f07-drift, lines 8 and 12: `diagnostics.unknownTypes`.**
   Lines with no `payload.type` are `unknown` blocks with `meta.eventType: "(none)"` and count a missing field `envelope.payload.type`. (A) They also count in `unknownTypes["(none)"]`. (B) They do not.
   Used: B. `unknownTypes` = `{context_probe: 2}`, `missingFields["envelope.payload.type"]` = 2.

7. **f07-drift, line 6: `tool_call` with no `toolName`.**
   Meta `tool`: (A) `""` (the contract's substitute), (B) absent. Used: A, `meta.tool` is `""` on the call and on its result block; the activity item has `tool: ""`. Missing field `tool_call.toolName` = 1.

8. **f03-subagent, lines 7 and 8: `meta.agent` on `sub_agent_complete` blocks.**
   The complete line has no `subAgentName`. Contract says "same meta". Used: the `subAgentName` of the matching start line. The same applies to the `agent` of `subagent_end` activity items.

9. **f03-subagent, child file `a1` line 0: id and `turnIndex` of the child steering block.**
   Section 3 gives id `steering:<doc.id>`; section 3's child-file id form is `s/<id>:<offset>`. Used: `steering:<doc.id>` and no `turnIndex` (always-on form). The child `hook` block is a line block: id `s/<id>:628`, `turnIndex` 1.

10. **f08-switch: agent marker for the first line.**
    "Differs from the previous one seen" has no previous for the first line, so no marker is made, even though `session.json.agentMode` (`demo-reviewer`) differs from the first line's `demo-builder`. Same for models. Used: no marker for the first value. Markers: model at line 14, agent at line 22.

11. **Activity feed: `status` of `subagent_end` and the `line` field.**
    `status` uses the block status words (`ok` / `failed`), not the raw `success` / `error`. Items carry no `line`, only the fields named in section 12.

12. **Evicted blocks: token provenance.**
    8.4 gives `derived` only for anchored blocks. An evicted block leaves the anchored set (section 9), so it is written as `estimated`.

13. **f06-first-turn, f07-drift (end): sum of `pctOfWindow`.**
    With fresh blocks present the in-window sum exceeds `usagePercentage` (decision D-15). Both files follow 8.2 literally; see the README.
