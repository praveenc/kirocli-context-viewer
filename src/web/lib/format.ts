// Number and label formatting. Every number in the UI shows its provenance next to it.
import type { Provenance } from "../../core/types.js";

const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

export function fmtInt(n: number): string {
  return nf0.format(Math.round(n));
}

/** Tokens: whole numbers above 10, one decimal below. */
export function fmtTokens(n: number): string {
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
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}

export function fmtAgo(iso: string | undefined, now = Date.now()): string {
  if (!iso) return "—";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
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
