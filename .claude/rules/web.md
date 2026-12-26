---
paths:
  - "src/web/**/*"
---

# Web UI

- Show session content as React text. Never use `dangerouslySetInnerHTML`.
- No remote fonts, scripts or images: the CSP blocks them and the app makes no network calls.
- `src/web` may import types and pure helpers from `src/core`. It never imports `src/server`, `src/cli` or `node:` modules.
- Do not fetch block content until the user opens the item.
- A status, a mark or a block type needs a shape, an icon or a label. Color alone is not enough.
- Every control works from the keyboard and has a visible focus ring.
- The page never scrolls sideways. A wide table scrolls in its own box.
- Long lists stay virtual. A filter must respond within 100 ms at 50,000 blocks.
- Wrap `localStorage` in try/catch, and store display preferences only, never session content.
- A static test fails on a CSS class that no component names. List a class built from state in `tests/static/unused-css.test.ts`.
- After a layout change, look at real screenshots at 1024, 1440 and 1920 px. DOM checks miss visual defects.
