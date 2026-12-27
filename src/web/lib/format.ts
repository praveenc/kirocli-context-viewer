// Number and label formatting. Every number in the UI shows its provenance next to it.
import type { Provenance, TurnSummary } from "../../core/types.js";

const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const nf3 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });

/** The unit of token and character counts: thousands, millions, or every digit (D-113). */
export type NumberStyle = "k" | "M" | "raw";
let style: NumberStyle = "k";

export function setNumberStyle(s: NumberStyle): void {
  style = s;
}

/** One unit for every size, so rows compare at a glance: 12,345 is 12.3k and 147 is 0.15k. */
function inUnit(n: number, unit: "k" | "M"): string {
  if (n === 0) return "0";
  const v = n / (unit === "k" ? 1000 : 1_000_000);
  if (Math.abs(v) >= 1) return `${nf1.format(v)}${unit}`;
  const least = unit === "k" ? 0.01 : 0.001;
  if (Math.abs(v) < least / 2) return `<${least}${unit}`;
  return `${(unit === "k" ? nf2 : nf3).format(v)}${unit}`;
}

/** Characters: whole numbers when raw. */
export function fmtInt(n: number): string {
  return style === "raw" ? nf0.format(Math.round(n)) : inUnit(n, style);
}

/** Tokens. Raw: whole numbers above 10, one decimal below. */
export function fmtTokens(n: number): string {
  if (style !== "raw") return inUnit(n, style);
  return n >= 10 ? nf0.format(Math.round(n)) : nf1.format(n);
}

/** Percentages to two decimals, so a 0.1 change is always visible. */
export function fmtPct(p: number): string {
  if (p === 0) return "0%";
  if (p < 0.01) return "<0.01%";
  return `${p.toFixed(2)}%`;
}

export function fmtCredits(c: number | null | undefined): string {
  if (c === null || c === undefined) return "unknown";
  return c.toFixed(c < 1 ? 3 : 2);
}

export function fmtMs(ms: number | undefined): string {
  if (ms === undefined) return "—";
  // Round first, then choose the unit: 59.96 s is "1 min 0 s", not "60.0 s".
  if (Math.round(ms) < 1000) return `${Math.round(ms)} ms`;
  if (ms < 59_950) return `${(ms / 1000).toFixed(1)} s`;
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)} min ${s % 60} s`;
}

export function fmtAgo(iso: string | undefined, now = Date.now()): string {
  if (!iso) return "—";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s} s ago`;
  if (Math.round(s / 60) < 60) return `${Math.round(s / 60)} min ago`;
  if (Math.round(s / 3600) < 24) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

/** A share for headlines and rows: whole numbers from 10 percent, one decimal below. */
export function fmtShare(p: number): string {
  if (p <= 0) return "0%";
  if (p < 0.1) return "under 0.1%";
  return `${p >= 10 ? Math.round(p) : p.toFixed(1)}%`;
}

export const PROVENANCE_LABEL: Record<Provenance, string> = {
  reported: "reported",
  derived: "derived",
  estimated: "estimated",
};

export const PROVENANCE_HELP: Record<Provenance, string> = {
  reported: "Written by kiro-cli in the session files.",
  derived: "Computed from kiro-cli's own figures or from file content.",
  estimated: "Estimated: kiro-cli's total shared out by characters.",
};

export const GROUP_LABEL: Record<string, string> = {
  "always-on": "Always-on",
  "on-demand": "On-demand",
  conversation: "Conversation",
  "tool-io": "Tool I/O",
  other: "Other",
};

export const STATUS_LABEL: Record<string, string> = {
  ok: "pass",
  failed: "fail",
  denied: "denied",
  cancelled: "cancelled",
  missing: "no result",
  pending: "running",
  none: "no status",
};

/** The tool calls of a turn. The parts always add up to the total. */
export function toolCounts(t: TurnSummary["tools"]): { text: string; title: string } {
  const other = t.total - t.ok - t.failed - t.denied;
  return {
    text: `${t.ok} pass · ${t.failed} fail · ${t.denied} denied${other > 0 ? ` · ${other} other` : ""}`,
    title: other > 0 ? `Other: ${t.cancelled} cancelled, ${t.missing} with no result, ${t.pending} running` : "Tool calls: pass, fail, denied",
  };
}
