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

![The dashboard: one sentence that names the biggest cost, four figures, the context chart, the ranked list and the inspector](images/session-view.png)

The page opens on one sentence that names the biggest cost. The line below it names what else to look at.

Four figures follow. Click one to see what is behind it:

| Figure | What it shows | A click |
|---|---|---|
| Window used | The share of the window in use, as Kiro CLI records it. After a compaction it is an estimate until the next model request. | Clears the filter |
| Biggest jump | The most tokens that one request added, with its turn and its largest item | Opens that item and filters to its turn |
| Failed or blocked calls | How many calls failed, were blocked or were cancelled, and the tokens they still take | Filters to those calls, by item |
| Startup size | The tokens that load before your first prompt | Opens the startup budget |

### Units

Token and character counts are in thousands: `12.3k`, and `0.15k` for 147. To change the unit, use **k**, **M** or **Raw** in the top bar. **Raw** shows every digit. The switch changes every panel, and the viewer keeps your choice. Percentages and credits do not change.

### Context over time

The chart has three lanes on one axis. Each column is one model request, and the labels below show where each turn starts.

- **Bands** show the tokens of each group: always-on, tool I/O, conversation, on-demand and other. The first column is what loaded before your first prompt. The axis ends just above the highest column, so read its percentage.
- **Added** shows the tokens each request added. The largest is red.
- **Calls** marks failed calls with a cross, blocked calls with a square and cancelled calls with a circle. A number next to a mark is a count.

Click a band to filter the list to its group. Click a bar to open what that request added, or a mark to open the call. The letters C, R, M and A mark a compaction, a revert, a model switch and an agent switch.

Click **Replay** to draw the chart request by request, from startup to now. You can pause, resume or stop it. A replay changes this panel only: the figures, the list and the inspector stay at the latest state.

With the keyboard, move to the chart, press the left and right arrows to read each request, and press Enter to open it.

### What's using the context

The list ranks what takes the most tokens. It shows 8 rows, and a button shows the rest. It opens grouped by block type. Click a type to see its blocks, or group the list by item, tool or MCP server.

Repeated calls with the same tool and target are one row, and so are all failures of one tool. When you group by item, a hint under many rows says what you can do.

### The inspector

Click a row, a bar or a mark to open the item. The inspector shows its content first:

- **A tool call** shows why it failed, its arguments, its result, and the hooks that ran with it. A long output shows its first lines, the start of its heaviest part and its last lines. Click *Show all lines* for the rest.
- **A steering file, a skill or the system instructions** shows the text once and when it loaded.
- **An MCP server** shows its calls and the tools this session used.
- **A hook** shows each run. Kiro CLI does not record which call a hook belongs to, so the viewer links the nearest one and says so.
- **Unattributed** shows, for each category, what Kiro CLI reports against what the viewer found.

*Block details* at the end holds the block id, the type, the request, the characters and where each number came from. The address of the page holds the open item, so the Back button works. Press Escape to close the inspector.

### Where the numbers come from

Kiro CLI records no token count for a block. A lighter number is an estimate. Hold the pointer over a number to see how it was made.

| Kind | Meaning |
|---|---|
| reported | Kiro CLI wrote this number to the session files: the usage percentage, the window size, the character count of each category, and the credits. |
| derived | The viewer computed it from Kiro CLI's figures or from the file content. One example is the tokens in use: the usage percentage multiplied by the window size. |
| estimated | The viewer shared a total out by characters. The token count of each block is an estimate. |

The totals always match Kiro CLI's own figures. Each time Kiro CLI records new figures, the viewer scales its estimates to fit them.

Some parts of the window have no record on disk. For example, Kiro CLI records the size of the tool schemas but not the schemas themselves. Where the viewer finds less text than Kiro CLI reports for a category, it shows the remainder as an *Unattributed* block. Where it finds more, it scales the blocks down and marks the category *over-counted*.

### Details

The **Details** button opens a drawer with five tabs. A row in it opens in the inspector.

#### Startup budget

Startup budget lists everything that loads before the first prompt: the agent prompt, the steering files, the agent's file resources, and the tool and skill indexes. The sizes are those at the first anchor after the always-on split, even if later turns change them. The tab says which turn the sizes are from. A new session has no split until its first turn ends. Until then the tab shows the split of an earlier session with the same agent and folder, labeled as a preview.

#### Activity

Activity lists tool calls with their result (pass, fail, denied), skill loads, steering files, hooks, sub-agent runs and compactions.

![The Activity tab with passed, failed and denied tool calls](images/activity.png)

#### All blocks

![The window split by block type, and the legend](images/window-panel.png)

The bar splits the used part of the window by block type. Each type has its own color and its own icon with a label. Click a type in the legend to show only that type in the table. The unit switch at the top right is the same one as in the top bar.

The table lists every block in window order. Filter by type, group, status, turn, sub-agent run or title. The scope is the main session or one sub-agent run. Filters change the table only. The totals stay the same. A table that is wider than the drawer scrolls sideways, and a shadow at its edge shows that more columns are on that side.

#### Turns and credits

This tab shows the session credits, then each turn's model, effort, agent, model requests, credits, context at the end of the turn and approval wait. The tool calls are counted as pass, fail and denied. "Other" counts the calls that were cancelled, have no result or still run. If Kiro CLI recorded no credits for a turn, the turn shows "unknown", not 0.

![The Turns table with a model switch in turn 2](images/turns.png)

The chart below it draws the credits of each model request. Kiro CLI records the session credits after each request, so the viewer takes the rise since the request before. The bars of a turn add up to that turn's credits.

![Usage and credits per request, with a model switch (M) and an agent switch (A)](images/timeline.png)

### Sub-agent runs

A sub-agent runs in its own window. Open a sub-agent run from its block or from the activity list to see the blocks of that run. Kiro CLI records no context figures and no credits for each run, so those numbers are estimates. The session's *delegated* credits are the total cost of all sub-agent runs.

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

The page footer shows the viewer version and the Kiro CLI version that the viewer was checked with, for example `kcv 0.2.2 · checked with Kiro CLI 3.14`. Kiro CLI does not write its version in the session files. If your Kiro CLI version is different, run `kcv doctor`.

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

The viewer loads the file again when you save it. A new type is checked before the built-in types. An entry with a built-in id changes only the fields it names, for example the color. If the file is not valid, the viewer keeps the built-in types and shows the reason in the top bar. [`src/core/manifest/builtin.ts`](../src/core/manifest/builtin.ts) lists the built-in types, the match keys and the icon names. The `where` keys are the fields that file lists for each event, for example `tool`, `toolName`, `server`, `skillLoad` and `success` for `tool_result`. A key that is not in the list for the event never matches. You cannot set the size or the title of a block: the keys `charsFrom` and `titleFrom` are not valid.

## Limits

- Kiro CLI records no token counts and no prompt cache data. Per-block tokens are estimates (see the table above).
- Kiro CLI records the size of each category once per turn. Between those records, new blocks are estimated, and they are scaled to each new usage percentage.
- In long sessions, past about 30 turns, Kiro CLI keeps less history in the window than the session file holds, and it leaves no marker on disk. The viewer keeps Kiro CLI's totals and marks the history category *over-counted*.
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
