# kirocli-context-viewer

[![verify](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml)
[![Release](https://img.shields.io/github/v/release/praveenc/kirocli-context-viewer)](https://github.com/praveenc/kirocli-context-viewer/releases/latest)
[![Node.js 22.12+](https://img.shields.io/badge/node-%E2%89%A522.12-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

See what fills the context window of a Kiro CLI session, and what it costs, while the session runs.

The viewer reads the session files that Kiro CLI writes on your machine. It shows every part of the window as a block: the system instructions, steering files, tool schemas, skills, prompts, replies, tool calls and tool results. For each block you see its size and its share of the window. Session credits and the credits of each turn are on the same screen.

Use it when you change an agent. Run a session with the change, then compare the context and the credits it costs before you push it.

![The viewer following a session: the window bar, the block list, the largest consumers and the turns](docs/screenshot.png)

The screenshot shows a test fixture. Every name and number in it is invented.

## Before you start

You need:

- **Node.js 22.12 or later**, with npm. To check, run `node --version`.
- **Kiro CLI 3.14** or a close version. The viewer reads the session store in `~/.kiro/sessions/`. It does not read the legacy store in `~/.kiro/sessions/cli/`.
- **Linux or macOS.**
- **A host that only you use.** The viewer has no login. See [Privacy and security](#privacy-and-security).

## Install

1. Get the code:

   ```sh
   git clone https://github.com/praveenc/kirocli-context-viewer.git
   cd kirocli-context-viewer
   ```

2. Install the dependencies. This step also builds the viewer.

   ```sh
   npm install
   ```

To update later, run `git pull` and then `npm install` in the same folder.

## Start

1. In the repository folder, start the viewer:

   ```sh
   npm start
   ```

   The command prints the address it listens on and a URL:

   ```text
   kcv listening on 127.0.0.1:4680
   http://127.0.0.1:4680/
   ```

2. Open the URL in a browser.
3. Choose a session from the list. The session you started last is at the top.
   - To find a session, type in the search box. Press `/` to go to the box, and press Enter to open the only match.
   - To narrow the list, choose an agent, a folder, a time range or a state. Click an agent name in the list to show only that agent's sessions.
   - Click a column heading to sort by it.
4. Use Kiro CLI as usual. The view updates as Kiro CLI writes to the session. You do not need to reload the page.
5. To go back to the session list, click **Kiro CLI context viewer** with the home icon, at the top left.
6. To stop the viewer, press Ctrl+C.

To give an option to `npm start`, put `--` before it, for example `npm start -- --port 4600`.

To open another session without going back to the list, click the session name in the top bar. The list opens over the view and keeps your filters. Press Escape to close it.

![The session list with its search box and filters](docs/sessions.png)

Sessions with no model request yet are hidden. Select *Show sessions with no model request* to see them.

### Optional: run it as `kcv` from any folder

`npm start` works only in the repository folder. To start the viewer from any folder with the short command `kcv`:

1. In the repository folder, run:

   ```sh
   npm link
   ```

   The command can finish with no output. That is normal.

2. Open a new terminal window.
3. Run `kcv --version`. The command prints the version, for example `0.1.0`.

If step 3 prints `command not found`, the folder where npm puts commands is not on your `PATH`:

1. Run `npm prefix -g`. The command prints a folder, for example `/opt/homebrew` or `~/.nvm/versions/node/v22.12.0`.
2. If you installed Node.js with mise, run `mise reshim`. If you installed it with asdf, run `asdf reshim nodejs`. Then do step 3 again.
3. Otherwise, add the `bin` folder of that folder to your `PATH`. For zsh, the default shell on macOS, run this command and open a new terminal window:

   ```sh
   echo 'export PATH="$(npm prefix -g)/bin:$PATH"' >> ~/.zshrc
   ```

You can always use `npm start --` in place of `kcv`. In the rest of this README, `kcv` and `npm start --` do the same thing.

### Options

| Option | Use |
|---|---|
| `--port 4680` | Listen on another port. `--port 0` picks a free port. |
| `--session sess_<id>` | Print a URL that opens this session. |
| `--open` | Open the URL in your default browser. |
| `--kiro-home ~/.kiro` | Read a Kiro CLI home in another folder. |
| `--help` | Show all commands and options. |

### View from another computer

The viewer listens on 127.0.0.1 only. To see it from your laptop while it runs on a remote host, forward the port over SSH. Do not open the port to the network.

1. On your laptop, run:

   ```sh
   ssh -L 4680:127.0.0.1:4680 you@devbox
   ```

2. On the remote host, in that SSH session, go to the repository folder and run `npm start`.
3. On your laptop, open `http://127.0.0.1:4680/`.

### If something goes wrong

| Message or symptom | What to do |
|---|---|
| `kcv: port 4680 is in use` | Another program uses the port. Run `npm start -- --port 4700`, or `npm start -- --port 0` for any free port. |
| `kcv: no session store at …/sessions` | Kiro CLI has not written a session yet. Run `kiro-cli` once. If your Kiro CLI home is in another folder, pass `--kiro-home`. |
| `kcv: command not found` | Use `npm start --` in the repository folder, or see [Optional: run it as `kcv` from any folder](#optional-run-it-as-kcv-from-any-folder). |
| The session list is empty | The viewer shows V3 sessions only. Check that `~/.kiro/sessions/` has files. |
| Numbers look wrong after a Kiro CLI upgrade | Run `kcv doctor`. See [After a Kiro CLI upgrade](#after-a-kiro-cli-upgrade). |

## Read the view

### The window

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

- **Blocks** lists every block in window order. Filter by type, group, status, turn, sub-agent run or title. Filters change the list only. The totals stay the same.
- **Largest consumers** ranks the five biggest blocks. You can show up to 20, and you can rank by type, tool, MCP server, skill or steering file instead.
- **Turns** shows each turn's model, effort, agent, model requests, credits, context at the end of the turn and approval wait. If Kiro CLI recorded no credits for a turn, the turn shows "unknown", not 0.
- **Startup budget** lists everything that loads before the first prompt: the agent prompt, the steering files, the agent's file resources, and the tool and skill indexes. A new session has no split until its first turn ends. Until then the panel shows the split of an earlier session with the same agent and folder, labeled as a preview.
- **Context over time** draws the usage percentage for each model request. It marks turn starts, compactions, and changes of model or agent.
- **Activity** lists tool calls with their result (pass, fail, denied), skill loads, steering files, hooks, sub-agent runs and compactions.

Click a block to open it. The panel shows the block's content, its metadata, its share of the window and of the used part, and where each number came from. JSON content is highlighted, and you can fold it.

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

The viewer loads the file again when you save it. A new type is checked before the built-in types. An entry with a built-in id changes only the fields it names, for example the color. If the file is not valid, the viewer keeps the built-in types and shows the reason in the top bar. `src/core/manifest/builtin.ts` lists the built-in types, the match keys and the icon names.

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

`npm run verify` writes `evidence/summary.md`, with one row for each acceptance criterion in `docs/spec.md`. The tests use invented fixtures in `fixtures/`. The golden files in `fixtures/golden/` set the expected results, and `fixtures/LOCK.sha256` pins them. The design is in `docs/spec.md`, `docs/plan.md` and `docs/ledger-contract.md`, and `docs/decisions.md` records the decisions made during the build.

## License

MIT. See [LICENSE](LICENSE).
