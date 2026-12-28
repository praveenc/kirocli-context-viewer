# Kiro CLI context viewer: user guide

This guide tells you how to read the view, what to do after a Kiro CLI upgrade, how to add a block type, and what the viewer cannot do. To install and start the viewer, see the [README](../README.md).

- [Read the view](#read-the-view)
- [After a Kiro CLI upgrade](#after-a-kiro-cli-upgrade)
- [Add a block type](#add-a-block-type)
- [Limits](#limits)
- [Privacy and security](#privacy-and-security)
- [Develop](#develop)

The screenshots show test fixtures. Every name and number in them is invented.

## Read the view

### The first look

![The dashboard: five figures, What to fix, the context chart and the turns](images/session-view.png)

The page is one column. It starts with what matters most and ends with every block:

1. Five figures.
2. **What to fix**: likely waste, with a fix for each.
3. **Context over the session**: when the window grew.
4. **Which turn did it**: what each turn added.
5. **Where the window goes**: which part, which block and what is inside it.
6. **Blocks**: every block in the window.

Click a figure to see what is behind it:

| Figure | What it shows | A click opens |
|---|---|---|
| Context used | The share of the window in use, as Kiro CLI records it. After a compaction it is an estimate until the next model request. The turns left assume that each turn adds what the last three did on average. | Nothing. It clears the filter. |
| Biggest jump | The most tokens that one request added | The largest block of that request |
| Loaded, never used | Tokens that were sent with the requests, but that this session never called or loaded | The list, by block |
| Failed or denied | How many tool calls failed or were denied, and the tokens they still take | The calls, each with its reason |
| Credits | The credits of the session, and the turn that cost the most | The credits of each turn |

### Harness parts

The page colors each block by the part of the agent it comes from: system prompt, tool schemas, skills, steering, files, conversation, tool calls, tool output, sub-agents and other. Hold the pointer over a name below the chart to see what it covers.

Click a part, a turn or a cell to narrow the page to it. **Reset filters** in the top bar shows how many filters are on. It clears them all and ends a replay.

### Numbers and theme

Counts are short: `12.3k`. To see every digit, choose **1,234** in the top bar. The theme follows your system until you choose **Light** or **Dark**. The viewer keeps both choices in this browser.

### What to fix

![Four findings, each with its size, the reason and a fix](images/findings.png)

The line shows how many findings there are and the worst one. Open it to see them all. The viewer looks for:

- a large output from a call that had no limit
- tool schemas and tools that were never called
- a large section of a skill
- calls that failed or were denied
- skills that were never loaded
- a large always-on block that Kiro CLI did not split, so its schemas and skills could not be checked

A finding is *high* from 15% of the used window, *medium* from 5%, and *low* below that. Click a block in a finding to open it.

### Context over the session

The line shows the share of the window after each model request. The axis ends just above the highest point, so read its percentage. An open dot is a request that added nothing. The bars below show what each request added, by part. The bands are the turns, with the start of each prompt at the top. The marks under the request numbers show a loaded skill, loaded tools, a sub-agent, an attached file, a compaction, a failed call and a denied call.

Click a request to open it, a mark to open its block, or the name of a turn to filter by it. With the keyboard, move to the chart and press the left and right arrows. In a very long session, one bar holds several requests.

Click **Replay** under the chart to watch the session grow, or move the slider to one request. The whole page then shows the session as of that request. Kiro CLI does not record what a block weighed earlier, so block sizes in a replay are estimates.

### Which turn did it

![The turns, with turn 6 open to show its two requests and a denied call](images/turns.png)

Each bar starts where the window stood before the turn and grows by what the turn added. Click a turn to see its requests, with each tool result under its call. Click **Inspect** or a block to open it in the inspector. A long session shows its latest 50 turns first.

If Kiro CLI recorded no credits for a turn, the turn shows a dash, not 0.

**Turn × part** shows the same turns as a table. A darker cell holds more tokens, and a mark in a cell is a failed or denied call.

![The turns by harness part](images/matrix.png)

### Where the window goes

![Three columns: harness part, block, and inside the block](images/breakdown.png)

The height is tokens of the used window. The first column is the part, the second its blocks, and the third what is inside a block, where the session files record it. A dashed box holds what was never used, or many small blocks together.

### Blocks

The table shows the 15 largest blocks in the window. A button shows the rest. Click a column heading to sort by it, or group the table by turn or by part. A block that left the window is not in the table. It is in its turn, with the tag *evicted*.

### The inspector

![The inspector over the dashboard, with the output of a test run](images/inspector.png)

The inspector opens over the right side of the page. For a block it shows:

- its size, and its share of the used space and of the window
- why a call failed, why an output is big, and how to fix it
- the call that produced a result, or what a call put in the window, and the hooks that ran with it. Kiro CLI does not record which call a hook belongs to, so the viewer links the nearest one and says so.
- its turn, its request and its details
- what is inside it, and which of that was never used
- its content. A long output shows its first lines, the start of its heaviest part and its last lines. Click *Show all lines* for the rest.

An *Unattributed* block shows, for each category, what Kiro CLI reports against what the viewer found.

The links at the top go to the turn and the request. The arrows step through turns and requests. The address of the page holds the open item, so the Back button works. Press Escape to close the inspector.

### Where the numbers come from

Kiro CLI records no token count for a block. A `~` in front of a number means an estimate. Hold the pointer over a number to see how it was made. The table and the inspector also show a mark for each kind:

| Mark | Kind | Meaning |
|---|---|---|
| ● | reported | Kiro CLI wrote this number to the session files: the usage percentage, the window size, the character count of each category, and the credits. |
| ◐ | derived | The viewer computed it from Kiro CLI's figures or from the file content. One example is the tokens in use: the usage percentage multiplied by the window size. |
| ◌ | estimated | The viewer shared a total out by characters. The token count of most blocks is an estimate. |

The totals always match Kiro CLI's own figures. Each time Kiro CLI records new figures, the viewer scales its estimates to fit them.

Some parts of the window have no record on disk. For example, Kiro CLI records the size of the tool schemas but not the schemas themselves. Where the viewer finds less text than Kiro CLI reports for a category, it shows the remainder as an *Unattributed* block. Where it finds more, it scales the blocks down.

*Never used* counts only what the session files show. Kiro CLI does not name its built-in tools, so they do not count. MCP schemas count only when the session called no MCP tool. The size of an unused skill is an estimate.

### Sub-agent runs

A sub-agent runs in its own window. Open the block of a sub-agent and click **Open sub-agent run** to see the blocks of that run. Kiro CLI records no context figures and no credits for each run, so those numbers are estimates. The session's *delegated* credits are the total cost of all sub-agent runs.

### Stream states

| State | Meaning |
|---|---|
| Live | The connection is open and the session is writing. |
| Idle | The connection is open, but the session is not writing. |
| Stale | The viewer received nothing for 2 seconds. The connection reopens by itself. |
| Session not found | The session is not in the store. Its link is wrong or its files are gone. |

## After a Kiro CLI upgrade

The session file format has no documentation, and it can change in any release. After an upgrade, run:

```sh
kcv doctor
```

The command reads your newest sessions and reports unknown event types, missing fields and fields the viewer does not read. It also compares the viewer's counts with Kiro CLI's figures for each category. It prints key names, types and numbers only, never content. Add `--json` for machine-readable output or `--limit 50` to read fewer sessions.

The page footer shows the viewer version and the Kiro CLI version that the viewer was checked with, for example `Version 0.4.0 · checked with kiro-cli 3.14`. Kiro CLI does not write its version in the session files. If your Kiro CLI version is different, run `kcv doctor`.

## Add a block type

You can add or change block types without changing the code. Write a file at `~/.config/kirocli-context-viewer/block-types.json`:

```json
{
  "schema": 1,
  "types": [
    {
      "id": "tool.result.shell",
      "group": "tool-io",
      "category": "toolIO",
      "label": "Shell output",
      "icon": "terminal",
      "color": "#0f766e",
      "match": { "event": "tool_result", "where": { "tool": "execute_bash" } }
    }
  ]
}
```

The viewer loads the file again when you save it. A new type is checked before the built-in types. A type counts in the harness part of its category, for example `Tool output` for `toolIO`. To choose another part, add `"aspect"`, for example `"aspect": "Files"`; the spec lists the ten names. The page takes the color of a block from its part. `icon` and `color` are still required, but the page does not show them. An entry with a built-in id changes only the fields it names, for example the label. If the file is not valid, the viewer keeps the built-in types and shows the reason in the top bar. [`src/core/manifest/builtin.ts`](../src/core/manifest/builtin.ts) lists the built-in types, the match keys and the icon names. The `where` keys are the fields that file lists for each event, for example `tool`, `toolName`, `server`, `skillLoad` and `success` for `tool_result`. A key that is not in the list for the event never matches. You cannot set the size or the title of a block: the keys `charsFrom` and `titleFrom` are not valid.

## Limits

- Kiro CLI records no token counts and no prompt cache data. Per-block tokens are estimates (see the table above).
- Kiro CLI records the size of each category once per turn. Between those records, new blocks are estimated, and they are scaled to each new usage percentage.
- In long sessions, past about 30 turns, Kiro CLI keeps less history in the window than the session file holds, and it leaves no marker on disk. The viewer keeps Kiro CLI's totals and scales the history blocks down.
- Sizes are not recorded for each tool schema, each MCP server or each skill index entry. Only category totals exist. The size of one tool is known when the session loaded it on demand.
- Kiro CLI records that a hook ran, but not its command, its output or the call it belongs to.
- The viewer reads session files only. It does not read Kiro CLI's configuration, so an MCP server that the session never used is not listed.
- The viewer does not read the legacy session store, cloud sessions, or sessions on other machines.

## Privacy and security

Session files can hold customer data. The viewer is built for that.

- It only reads. It never writes under `~/.kiro`.
- It keeps session content in memory and writes no cache, export or log that holds content.
- It listens on 127.0.0.1 only, and it has no option to listen on another address. It refuses requests that name another host, and requests from other websites.
- It masks secrets in the content it shows: tokens, passwords, API keys, AWS keys, private keys, and `Authorization` and `Cookie` headers. To see the original text of one block, click *Reveal*. The reveal lasts until you reload the page and is never stored.
- It has no login. Any account on the machine can connect to the port, so run the viewer only on a host that only you use.

## Develop

```sh
npm run verify            # the full gate: types, lint, fixtures lock, unit, golden, property, integration, browser tests and benches
npm run verify -- --through M2    # only the criteria up to one milestone
npx playwright install chromium   # one time, for the browser tests
```

`npm run verify` writes `evidence/summary.md`, with one row for each acceptance criterion in [`docs/spec.md`](spec.md). Git ignores `evidence/`: the evidence of a run is the `evidence` artifact of its CI run. Only `npm run verify` writes `evidence/`. CI runs the same gate in parallel jobs: each job runs `node scripts/verify.mjs --part <static|unit|e2e|timing>`, and the `verify` job runs `--collect` to map all the reports to the criteria. `npm test` and `npx playwright test` do not change it. The tests use invented fixtures in `fixtures/`. The golden files in `fixtures/golden/` set the expected results, and `fixtures/LOCK.sha256` pins them. The design is in [`docs/spec.md`](spec.md), [`docs/plan.md`](plan.md) and [`docs/ledger-contract.md`](ledger-contract.md), and [`docs/decisions.md`](decisions.md) records the decisions made during the build.
