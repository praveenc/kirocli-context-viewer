// Number and label formatting.
import type { Provenance } from "../../core/types.js";

/** How token and character counts look: 1.2k or 1,234. */
export type NumberStyle = "short" | "full";
let style: NumberStyle = "short";

export function setNumberStyle(s: NumberStyle): void {
  style = s;
}

export const fmtFull = (n: number): string => Math.round(n).toLocaleString("en-US");

/** A token or character count. Below 1,000 every digit shows in both styles. */
export function fmtTokens(n: number): string {
  if (n > 0 && n < 0.5) return "<1";
  if (style === "full" || n < 999.5) return fmtFull(n);
  if (n >= 999_500) return `${(n / 1e6).toFixed(2)}M`;
  return `${(n / 1000).toFixed(n >= 99_950 ? 0 : 1)}k`;
}

/** Characters look like tokens, but are not: a separate name keeps the two apart (D-94). */
export const fmtChars = fmtTokens;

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

export function fmtWhen(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** A share of the used window: whole numbers from 10 percent, one decimal below. */
export function fmtShare(p: number): string {
  if (p <= 0) return "0%";
  if (p < 0.1) return "<0.1%";
  return `${p >= 9.95 ? Math.round(p) : p.toFixed(1)}%`;
}

export const PROVENANCE: Record<Provenance, { mark: string; help: string }> = {
  reported: { mark: "●", help: "Reported: kiro-cli wrote this number" },
  derived: { mark: "◐", help: "Derived: computed from reported numbers" },
  estimated: { mark: "◌", help: "Estimated: kiro-cli's total, shared out by characters" },
};

export const STATUS_LABEL: Record<string, string> = {
  ok: "ok",
  failed: "failed",
  denied: "denied",
  cancelled: "cancelled",
  missing: "no result",
  pending: "running",
};

export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
