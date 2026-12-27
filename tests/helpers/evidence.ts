// The only way a test writes into evidence/. `npm run verify` sets KCV_EVIDENCE=1; a plain
// `npm test` or `npx playwright test` leaves the evidence of the last run alone (#38).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { REPO } from "./live-writer.js";

export function writeEvidence(relPath: string, body: string): void {
  if (process.env.KCV_EVIDENCE !== "1") return;
  const p = join(REPO, "evidence", relPath);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, body);
}
