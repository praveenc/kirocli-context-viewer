// Number and label formatting. Every number in the UI shows its provenance next to it.
import type { Provenance } from "../../core/types.js";

const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** "full" shows every digit (12,345). "compact" shows thousands as k and millions as M (12.3k). */
export type NumberStyle = "full" | "compact";
let style: NumberStyle = "full";

export function setNumberStyle(s: NumberStyle): void {
  style = s;
}

/** 999 stays 999; 12,345 becomes 12.3k; 1,000,000 becomes 1M. One decimal, with a trailing .0 dropped. */
export function fmtCompact(n: number): string {
  const a = Math.abs(n);
  const one = (x: number) => nf1.format(Math.round(x * 10) / 10);
  if (a < 1000) return nf0.format(Math.round(n));
  if (a < 999_950) return `${one(n / 1000)}k`;
  return `${one(n / 1_000_000)}M`;
}

export function fmtInt(n: number): string {
  if (style === "compact") return fmtCompact(n);
  return nf0.format(Math.round(n));
}

/** Tokens: whole numbers above 10, one decimal below. */
export function fmtTokens(n: number): string {
  if (style === "compact" && Math.abs(n) >= 1000) return fmtCompact(n);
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
