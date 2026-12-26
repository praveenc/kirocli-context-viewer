// The layout audit (layout-audit.ts) at the narrow widths.
import { test } from "./harness.js";
import { auditLayout } from "./layout-audit.js";

for (const w of [390, 768, 1024])
  test(`AC-26 ui no sideways page scroll, overlapping boxes or spilled text at ${w} px`, async ({ page, kcv }) => {
    await auditLayout(page, kcv, w);
  });
