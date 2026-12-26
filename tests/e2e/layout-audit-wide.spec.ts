// The layout audit (layout-audit.ts) at the wide widths.
import { test } from "./harness.js";
import { auditLayout } from "./layout-audit.js";

for (const w of [1280, 1440, 1920])
  test(`AC-26 ui no sideways page scroll, overlapping boxes or spilled text at ${w} px`, async ({ page, kcv }) => {
    await auditLayout(page, kcv, w);
  });
