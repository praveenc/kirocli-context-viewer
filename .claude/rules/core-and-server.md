---
paths:
  - "src/core/**/*.ts"
  - "src/server/**/*.ts"
  - "src/cli/**/*.ts"
---

# Core, server and CLI

- Only `src/core/adapter` knows the field names of the Kiro CLI store. Everything else reads normalized events.
- `src/core` never imports `src/server`, `src/web` or `src/cli`. `src/server` never imports `src/web` or `src/cli`.
- An unknown event becomes a visible `unknown` block. A malformed line or a missing field is counted. None of them stops the view.
- `reduce()` changes the state in place and must cost O(1) per event, or O(categories) at a breakdown. Never scan every block there (D-28, D-100). `view()` is a pure function of the state.
- In the ledger, change `inWindow` and `chars` only through `put`, `setChars` and `evict`. They keep the per-category index correct.
- Every number carries a provenance: `reported` (Kiro CLI wrote it), `derived` (exact arithmetic) or `estimated`. A sum has the weakest provenance of its parts: estimated, then derived, then reported.
- No request value becomes a file path. Match ids against the directory listing or the ledger.
- Redact the whole text first, then cut it into ranges or labels. A cut secret can escape the patterns.
- `?reveal=1` needs the `X-KCV-Reveal: 1` header on a same-origin request.
- A new route goes in the table of `docs/spec.md` section 11.2. A static test checks this.
- A new field on a snapshot also needs its delta in `src/server/delta.ts` and its merge in `src/web/lib/store.ts`.
