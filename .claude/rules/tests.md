---
paths:
  - "tests/**/*"
  - "fixtures/**/*"
  - "scripts/**/*"
  - "playwright.config.ts"
  - "vitest.config.ts"
---

# Tests and fixtures

- `fixtures/store`, `fixtures/golden` and `fixtures/defs` are locked by `fixtures/LOCK.sha256`. Do not edit them or rewrite the lock to make a test pass. Build a new session in a temporary folder inside the test.
- Every value in a fixture or a test is invented. Never copy from a real session.
- Put the acceptance criterion id in the test name, for example `AC-20 …`. An unknown id fails a static test.
- Always `await fc.assert(...)`. An assert that is not awaited passes every test.
- A new spec file in `tests/e2e/` needs an entry in `tests/e2e/durations.json`.
- Tests that measure time carry the tag `@timing`. They run alone.
- Write into `evidence/` only through `tests/helpers/evidence.ts`.
- To check that a user can reach something, scroll with `page.mouse.wheel`, not with `scrollIntoView`.
- Tests run on Linux and macOS. Use `ControlOrMeta`, and no paths that differ only in case.
- Browser tests serve `dist/web`. Run `npm run build` before you run them.
