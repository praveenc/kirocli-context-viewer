# Contributing

Thank you for your help. Bug reports, fixes, tests and documentation are all welcome.

## Before you start

- **Small fix:** open a pull request. If an issue exists, name it.
- **New feature or a change in behavior:** open an issue first, so that we agree on the design before you write code.
- **An issue that somebody works on:** look for a linked pull request, and leave a comment before you start.

## Protect your data

Kiro CLI sessions can hold secrets, private code and personal data. Never put real session content in an issue, a pull request, a test or a screenshot. Use invented values, as the fixtures do.

If you find a security problem, do not write the details in a public issue. Open an issue that says only that you found one, and the maintainer will arrange a private way to send the details.

## Set up

You need Node.js 22.12 or later, and Linux or macOS.

```sh
git clone https://github.com/<your-name>/kirocli-context-viewer.git
cd kirocli-context-viewer
npm install
git switch -c fix/short-name
```

Start the branch name with `feat/`, `fix/`, `refactor/` or `docs/`.

To try the viewer on invented sessions instead of your own:

```sh
npm start -- --kiro-home fixtures/store --open
```

After you change the code, run `npm run build` before you start the viewer again.

## Rules for a change

- Make the smallest change that solves the problem. One pull request solves one problem.
- Add no runtime dependency. `src/core` and `src/server` use the Node.js standard library only.
- The viewer is read-only and local. It never writes under `~/.kiro`, never contacts a network host and binds to 127.0.0.1 only.
- Session content leaves the server only after redaction, and never goes to a log or a file.
- Do not edit `fixtures/store`, `fixtures/golden` or `fixtures/defs`. A lock file protects them. Build a new session in a temporary folder inside your test.
- When you change what the user sees, update [`docs/guide.md`](docs/guide.md) in the same pull request.
- When your change needs a design decision, describe it in the pull request. An accepted decision gets a line in [`docs/decisions.md`](docs/decisions.md).

[`AGENTS.md`](AGENTS.md) has the full rules, for people and for coding agents. [`docs/spec.md`](docs/spec.md) has the requirements.

## Test your change

Add a test that fails without your change. Start its name with the acceptance criterion that it checks, for example `AC-15 the session title is redacted`. The criteria are in section 13 of [`docs/spec.md`](docs/spec.md).

These commands need no browser and must pass before you open a pull request:

```sh
node scripts/verify.mjs --part static   # types, lint and the fixture lock
node scripts/verify.mjs --part unit     # unit, golden, property, integration and static tests
npm run build
```

For a quick loop, run one test file: `npx vitest run tests/unit/redact.test.ts`.

The browser tests are optional on your machine, because CI runs them. To run them, install the test browser once:

```sh
npx playwright install --only-shell chromium
npm run build && npm run e2e
```

## Open a pull request

1. Write commits in the [Conventional Commits](https://www.conventionalcommits.org/) style, for example `fix: redact the session title`. Keep the subject under 72 characters.
2. Push the branch to your fork, and open a pull request against `main`.
3. Say what changed and why. To close an issue, write `Closes #123`.
4. List the checks that you ran, and the checks that you did not run.

You can use AI tools. You are responsible for the change: read it, understand it and test it. Leave AI signatures out of the commits and the pull request.

## What happens next

- For your first pull request, a maintainer must approve the CI run. Until then, the checks do not start.
- The `verify` check must be green before a merge.
- A maintainer reviews the change and can ask for edits. Push them to the same branch.
- Pull requests are merged with a rebase, so your commits stay in the history under your name. If `main` moved and there is a conflict, rebase your branch on it.

By contributing, you agree that your work is under the [MIT license](LICENSE) of this project.
