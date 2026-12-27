// Compare a ledger view with a locked golden file (ledger contract section 13).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BUILTIN } from "../../src/core/manifest/index.js";
import { loadSessionDir } from "../../src/core/ledger/load.js";
import { view, type LedgerView } from "../../src/core/ledger/ledger.js";
import { readSessionMeta } from "../../src/core/store/discovery.js";
import type { Block } from "../../src/core/types.js";
import type { TokenEstimator } from "../../src/core/tokens/index.js";
import { REPO, fixtureDir } from "./live-writer.js";

export interface GoldenBlock {
  id: string;
  type: string;
  group: string;
  category: string;
  chars: number;
  tokens: number;
  pctOfWindow: number;
  pctOfUsed: number;
  provenance: { chars: string; tokens: string };
  status?: string;
  turnIndex?: number;
  inWindow: boolean;
  scope: unknown;
  meta: Record<string, unknown>;
}

export interface Golden {
  fixture: string;
  sessionId: string;
  session: { model: string; effort: string; agent: string };
  checkpoints: { after: "end" | { line: number }; window: Record<string, unknown> & { residuals?: unknown[] }; blocks: GoldenBlock[] }[];
  turns: Record<string, unknown>[];
  credits: Record<string, number> | null;
  markers: Record<string, unknown>[];
  activity: Record<string, unknown>[];
  diagnostics: { malformedLines: number; unknownTypes: Record<string, number>; missingFields: Record<string, number> };
  subLedgers: Record<string, { blocks: GoldenBlock[] }>;
}

export const GOLDEN_FIXTURES = [
  "f01-single-turn",
  "f02-tools",
  "f03-subagent",
  "f04-compaction",
  "f05-revert",
  "f06-first-turn",
  "f07-drift",
  "f08-switch",
  "f09-secrets",
] as const;

export function golden(name: string): Golden {
  return JSON.parse(readFileSync(join(REPO, "fixtures", "golden", `${name}.json`), "utf8")) as Golden;
}

export function ledgerAt(name: string, after: "end" | { line: number }, estimator?: TokenEstimator): LedgerView {
  const o: Parameters<typeof loadSessionDir>[1] = { manifest: BUILTIN };
  if (after !== "end") o.throughLine = after.line;
  if (estimator) o.estimator = estimator;
  return view(loadSessionDir(fixtureDir(name), o));
}

export function sessionMetaOf(name: string) {
  return readSessionMeta(fixtureDir(name));
}

const META_KEYS = ["tool", "server", "skill", "agent", "subExecutionId", "eventType"];
const TOK = 0.01;
const PCT = 0.0001;

export type Aspect = "structure" | "numbers";

/** Differences between a ledger block list and golden blocks, as readable lines. */
export function diffBlocks(actual: Block[], expected: GoldenBlock[], aspect: Aspect): string[] {
  const out: string[] = [];
  const byId = new Map(actual.map((b) => [b.id, b]));
  const want = new Set(expected.map((b) => b.id));
  for (const b of actual) if (!want.has(b.id)) out.push(`extra block ${b.id} (${b.type})`);
  for (const g of expected) {
    const a = byId.get(g.id);
    if (!a) {
      out.push(`missing block ${g.id} (${g.type})`);
      continue;
    }
    const p = (field: string, x: unknown, y: unknown) => out.push(`${g.id} ${field}: got ${JSON.stringify(x)}, want ${JSON.stringify(y)}`);
    if (aspect === "structure") {
      if (a.type !== g.type) p("type", a.type, g.type);
      if (a.group !== g.group) p("group", a.group, g.group);
      if (a.category !== g.category) p("category", a.category, g.category);
      if (a.status !== g.status) p("status", a.status, g.status);
      if (a.turnIndex !== g.turnIndex) p("turnIndex", a.turnIndex, g.turnIndex);
      if (a.inWindow !== g.inWindow) p("inWindow", a.inWindow, g.inWindow);
      if (JSON.stringify(a.scope) !== JSON.stringify(g.scope)) p("scope", a.scope, g.scope);
      if (a.provenance.chars !== g.provenance.chars) p("provenance.chars", a.provenance.chars, g.provenance.chars);
      for (const k of META_KEYS) {
        if (a.meta[k] !== g.meta[k]) p(`meta.${k}`, a.meta[k], g.meta[k]);
      }
    } else {
      if (a.chars !== g.chars) p("chars", a.chars, g.chars);
      if (Math.abs(a.tokens - g.tokens) > TOK) p("tokens", a.tokens, g.tokens);
      if (Math.abs(a.pctOfWindow - g.pctOfWindow) > PCT) p("pctOfWindow", a.pctOfWindow, g.pctOfWindow);
      if (Math.abs(a.pctOfUsed - g.pctOfUsed) > PCT) p("pctOfUsed", a.pctOfUsed, g.pctOfUsed);
      if (a.provenance.tokens !== g.provenance.tokens) p("provenance.tokens", a.provenance.tokens, g.provenance.tokens);
    }
  }
  return out;
}

export function diffWindow(v: LedgerView, g: Golden["checkpoints"][number]["window"]): string[] {
  const out: string[] = [];
  const w = v.window as unknown as Record<string, unknown>;
  const num = (k: string, tol: number) => {
    if (Math.abs(Number(w[k]) - Number(g[k])) > tol) out.push(`window.${k}: got ${w[k]}, want ${g[k]}`);
  };
  num("sizeTokens", 0);
  num("usedTokens", TOK);
  num("usagePercentage", PCT);
  if (w.usageKnown !== g.usageKnown) out.push(`window.usageKnown: got ${w.usageKnown}, want ${g.usageKnown}`);
  if (w.epoch !== g.epoch) out.push(`window.epoch: got ${w.epoch}, want ${g.epoch}`);
  if (g.residuals !== undefined && JSON.stringify(v.window.residuals) !== JSON.stringify(g.residuals)) {
    out.push(`window.residuals: got ${JSON.stringify(v.window.residuals)}, want ${JSON.stringify(g.residuals)}`);
  }
  return out;
}

/** Compare listed keys of each item, in order. Numbers within 1e-9. */
export function diffItems(name: string, actual: object[], expected: Record<string, unknown>[]): string[] {
  const out: string[] = [];
  if (actual.length !== expected.length) out.push(`${name}: got ${actual.length} items, want ${expected.length}`);
  expected.forEach((g, i) => {
    const a = (actual[i] ?? {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(g)) {
      const x = a[k];
      const same = typeof v === "number" && typeof x === "number" ? Math.abs(x - v) < 1e-9 : JSON.stringify(x) === JSON.stringify(v);
      if (!same) out.push(`${name}[${i}].${k}: got ${JSON.stringify(x)}, want ${JSON.stringify(v)}`);
    }
  });
  return out;
}
