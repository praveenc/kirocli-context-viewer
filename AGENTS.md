# Kiro CLI context viewer: agent instructions

A local, read-only web app that shows what fills the context window of a Kiro CLI session. TypeScript, Node 22, React 19, Vite. No runtime dependencies.

## Start

- Fetch the latest `origin/main` and work on a branch: `feat/`, `fix/`, `refactor/` or `docs/`.
- Do not read long docs whole. Find the heading with `grep -n`, then read that part:
  - `docs/spec.md`: requirements, routes, acceptance criteria (AC-01 to AC-30).
  - `docs/ledger-contract.md`: how events become blocks and tokens. It wins over the spec.
  - `docs/decisions.md`: why things are as they are, one line per decision (D-nn).
  - `docs/checkpoint.md`: current state and lessons learnt.

## Hard limits

- Never write under `~/.kiro`, and never contact a network host. The server binds to 127.0.0.1 only.
- Never write session content to a file or a log. Content leaves the server only after redaction.
- Read Kiro CLI session files only, not Kiro config files: those can hold tokens.
- Add no runtime dependency. `src/core` and `src/server` use the Node standard library only.
- Never commit real session content, local store counts or anything from `context/`.

## Work

- Make the smallest change that does the job. Do not refactor code the task does not need.
- Ask before you decide something the docs do not settle.
- Record a new decision as the next D-nn line in `docs/decisions.md`.

## Done

- These need no browser and must exit 0 locally: `node scripts/verify.mjs --part static`, `node scripts/verify.mjs --part unit` and `npm run build`.
- CI runs the browser tests and the benches on each pull request, except one that changes documentation only (D-120). Merge only when its `verify` check is green. Until then, report them as not run.
- Do not install a test browser on the owner's machine. `npm run verify` is the full gate, for a host that already has one.
- For a quick loop: `npm run typecheck`, `npm run lint`, `npx vitest run <file>`.
- Say what you did not check. Never report a step that did not run as passed.

## Git

- Do not commit, push or open a PR unless the owner asks.
- Conventional Commits, subject under 72 characters. No AI signatures.
- Commit `evidence/` only after a full `npm run verify` that passed. After a partial or failed run, undo it: `git restore evidence && git clean -fd evidence`.
- Rebase merges only.
