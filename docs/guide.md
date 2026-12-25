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

### The window

![The Context window panel: the usage percentage, the bar split by block type, and the legend](images/window-panel.png)

The large percentage is the share of the window in use. Kiro CLI records that figure after each model request, and the viewer labels it *reported*. After a compaction, Kiro CLI has no figure until the next model request, so the viewer shows its own estimate and labels it *estimated*. The bar below it splits the used part by block type, and the grey part is free. Each block type has its own color and its own icon with a label. Click a type in the legend to show only that type in the block list.

The panel also shows *Credits so far*: the credits the session has used up to now, as Kiro CLI recorded them.

To change how counts are shown, use the switch at the top right of the panel. **1,234** shows every digit. **1.2k** shows thousands as k and millions as M, for example 192.9k or 1M. The choice applies to every panel, and the browser keeps it for your next visit.

### Where the numbers come from

Every number has a small label that tells you where it came from.

| Label | Meaning |
|---|---|
| reported | Kiro CLI wrote this number to the session files: the usage percentage, the window size, the character count of each category, and the credits. |
| derived | The viewer computed it from Kiro CLI's figures or from the file content. One example is the tokens in use: the usage percentage multiplied by the window size. |
| estimated | The viewer shared a total out by characters. Kiro CLI records no token count per block, so the token count of each block is an estimate. |

The totals always match Kiro CLI's own figures. Each time Kiro CLI records new figures, the viewer scales its estimates to fit them.

Some parts of the window have no record on disk. For example, Kiro CLI records the size of the tool schemas but not the schemas themselves. Where the viewer finds less text than Kiro CLI reports for a category, it shows the remainder as an *Unattributed* block. Where it finds more, it scales the blocks down and marks the category *over-counted*.

### The panels

A table that is wider than its panel scrolls sideways inside the panel. A shadow at its left or right edge shows that more columns are on that side.

#### Blocks

Blocks lists every block in window order. Filter by type, group, status, turn, sub-agent run or title. Filters change the list only. The totals stay the same.

Click a block to open it. The panel shows the block's content, its metadata, its share of the window and of the used part, and where each number came from. JSON content is highlighted, and you can fold it.

#### Largest consumers

Largest consumers ranks the five biggest blocks. You can show up to 20, and you can rank by type, tool, MCP server, skill or steering file instead.

![The Largest consumers panel, ranked by block](images/largest-consumers.png)

#### Turns

Turns shows each turn's model, effort, agent, model requests, credits, context at the end of the turn and approval wait. If Kiro CLI recorded no credits for a turn, the turn shows "unknown", not 0.

![The Turns panel with a model switch in turn 2](images/turns.png)

#### Context over time

Context over time draws the usage percentage for each model request. It marks turn starts, compactions, and changes of model or agent.

The bars under the line show the credits of each model request. Kiro CLI records the session credits after each request, so the viewer takes the rise since the request before and labels it *derived*. The bars of a turn add up to that turn's credits. Hold the pointer over a bar or a dot to see its numbers.

![The Context over time panel: the usage line, a model switch (M), an agent switch (A) and the credits of each request](images/timeline.png)

#### Startup budget

Startup budget lists everything that loads before the first prompt: the agent prompt, the steering files, the agent's file resources, and the tool and skill indexes. The sizes are those at the first anchor after the always-on split, even if later turns change them. The panel says which turn the sizes are from. A new session has no split until its first turn ends. Until then the panel shows the split of an earlier session with the same agent and folder, labeled as a preview.

#### Activity

Activity lists tool calls with their result (pass, fail, denied), skill loads, steering files, hooks, sub-agent runs and compactions.

![The Activity panel with passed, failed and denied tool calls](images/activity.png)

#### Sub-agent runs

A sub-agent runs in its own window. Open a sub-agent run from its block or from the activity list to see the blocks of that run. Kiro CLI records no context figures and no credits for each run, so those numbers are estimates. The session's *delegated* credits are the total cost of all sub-agent runs.

### Stream states

| State | Meaning |
|---|---|
| Live | The connection is open and the session is writing. |
| Idle | The connection is open, but the session is not writing. |
| Stale | The viewer received nothing for 2 seconds. The connection reopens by itself. |

## After a Kiro CLI upgrade

The session file format has no documentation, and it can change in any release. After an upgrade, run:

```sh
kcv doctor
```

The command reads your newest sessions and reports unknown event types, missing fields and fields the viewer does not read. It also compares the viewer's counts with Kiro CLI's figures for each category. It prints key names, types and numbers only, never content. Add `--json` for machine-readable output or `--limit 50` to read fewer sessions.

The top bar shows the viewer version and the Kiro CLI version that the viewer was checked with, for example `kcv 0.2.2 · checked with Kiro CLI 3.14`. Kiro CLI does not write its version in the session files. If your Kiro CLI version is different, run `kcv doctor`.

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
- Sizes are not recorded for each tool schema, each MCP server or each skill index entry. Only category totals exist.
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

`npm run verify` writes `evidence/summary.md`, with one row for each acceptance criterion in [`docs/spec.md`](spec.md). Only `npm run verify` writes `evidence/`. CI runs the same gate in parallel jobs: each job runs `node scripts/verify.mjs --part <static|unit|e2e|timing>`, and the `verify` job runs `--collect` to map all the reports to the criteria. `npm test` and `npx playwright test` do not change it. The tests use invented fixtures in `fixtures/`. The golden files in `fixtures/golden/` set the expected results, and `fixtures/LOCK.sha256` pins them. The design is in [`docs/spec.md`](spec.md), [`docs/plan.md`](plan.md) and [`docs/ledger-contract.md`](ledger-contract.md), and [`docs/decisions.md`](decisions.md) records the decisions made during the build.
