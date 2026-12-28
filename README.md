<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/images/hero-dark.webp">
    <img src=".github/images/hero-light.webp" width="640" alt="A friendly ghost looks through a magnifying glass at a panel of colored blocks">
  </picture>
</p>

<p align="center">
  English · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a>
</p>

# kirocli-context-viewer

[![verify](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml)
[![Release](https://img.shields.io/github/v/release/praveenc/kirocli-context-viewer)](https://github.com/praveenc/kirocli-context-viewer/releases/latest)
[![Node.js 22.12+](https://img.shields.io/badge/node-%E2%89%A522.12-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](CONTRIBUTING.md)

See what fills the context window of a Kiro CLI session, and what it costs, while the session runs.

The viewer reads the session files that Kiro CLI writes on your machine. It shows every part of the window as a block: the system instructions, steering files, tool schemas, skills, prompts, replies, tool calls and tool results. For each block you see its size and its share of the window. The page opens on five figures and a list of what to fix. One click opens the turn, the request or the block behind each of them.

Use it when you change an agent. Run a session with the change, then compare the context and the credits it costs before you push it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/session-view-dark.png">
  <img src="docs/images/session-view.png" alt="The dashboard of a session: five figures, What to fix, a chart of the context after each request, and what each turn added">
</picture>

Open any block to see why it is there, how to make it smaller, and its content:

![The inspector over the dashboard: a test run that takes 55% of the used window, with the reason and a fix](docs/images/inspector.png)

The screenshots show a test fixture. Every name and number in them is invented.

## Before you start

You need:

- **Node.js 22.12 or later**, with npm. To check, run `node --version`.
- **Kiro CLI 3.14** or a close version. The viewer reads the session store in `~/.kiro/sessions/`. It does not read the legacy store in `~/.kiro/sessions/cli/`.
- **Linux or macOS**, and a current browser: Chrome 123, Firefox 120, Safari 17.5 or later.
- **A host that only you use.** The viewer has no login. See [Privacy and security](docs/guide.md#privacy-and-security).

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
5. To go back to the session list, click **Kiro context viewer** at the top left.
6. To stop the viewer, press Ctrl+C.

To give an option to `npm start`, put `--` before it, for example `npm start -- --port 4600`.

To open another session without going back to the list, click **Sessions** in the top bar. The list opens over the view and keeps your filters. Press Escape to close it.

![The session list with its search box and filters](docs/images/session-list.png)

Sessions with no model request yet are hidden. Select *Show sessions with no model request* to see them.

### Optional: run it as `kcv` from any folder

`npm start` works only in the repository folder. To start the viewer from any folder with the short command `kcv`:

1. In the repository folder, run:

   ```sh
   npm link
   ```

   The command can finish with no output. That is normal.

2. Open a new terminal window.
3. Run `kcv --version`. The command prints the version, for example `0.3.0`.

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
| The page says "This session does not exist" | The link is wrong, or the files of the session are gone. Click *Show all sessions*. |
| Numbers look wrong after a Kiro CLI upgrade | Run `kcv doctor`. See [After a Kiro CLI upgrade](docs/guide.md#after-a-kiro-cli-upgrade). |

## Learn more

The [user guide](docs/guide.md) has the rest:

- [Read the view](docs/guide.md#read-the-view): each panel, and where each number comes from.
- [After a Kiro CLI upgrade](docs/guide.md#after-a-kiro-cli-upgrade): check the viewer with `kcv doctor`.
- [Add a block type](docs/guide.md#add-a-block-type): add or rename block types without changing the code.
- [Limits](docs/guide.md#limits): what Kiro CLI does not record, and what the viewer cannot show.
- [Privacy and security](docs/guide.md#privacy-and-security): what the viewer reads, stores and masks.
- [Develop](docs/guide.md#develop): run the tests and the full verify gate.

## Contribute

Bug reports and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Never post real session content: it can hold secrets.

## License

MIT. See [LICENSE](LICENSE). The page uses the fonts Inter and JetBrains Mono, under the [SIL Open Font License](src/web/fonts/).
