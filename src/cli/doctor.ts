// kcv doctor: a read-only check of a local kiro-cli store for schema drift (FR-16).
// It prints key names, JSON types, counts and numbers. It never prints content, titles,
// session ids, paths or values.
import { join } from "node:path";
import { decodeLine, keyShape, READ_KEYS, ADAPTER_ID } from "../core/adapter/kiro3.js";
import { SESSION_JSON_KEYS } from "../core/adapter/session.js";
import type { Event } from "../core/adapter/events.js";
import { listSessions } from "../core/store/discovery.js";
import { nodeFs, type FsPort } from "../core/store/fsport.js";
import { LineFramer } from "../core/tail/framer.js";

export interface KeyDrift {
  type: string;
  key: string;
  jsonType: string;
  count: number;
}

export interface DoctorReport {
  adapter: string;
  generatedAt: string;
  sessionsFound: number;
  sessionsScanned: number;
  files: { main: number; child: number };
  lines: number;
  bytes: number;
  malformedLines: number;
  partialLastLines: number;
  eventTypes: Record<string, number>;
  unknownTypes: Record<string, number>;
  missingFields: Record<string, number>;
  /** Payload keys the adapter does not read, per event type. */
  newKeys: KeyDrift[];
  /** session.json keys the adapter does not read. */
  newSessionKeys: Record<string, number>;
  /** Filled by part 2 (reconciliation), when available. */
  reconciliation?: Reconciliation;
}

export interface CategoryResidual {
  category: string;
  breakdowns: number;
  reportedChars: number;
  countedChars: number;
  overCounted: number;
  meanAbsResidual: number;
}

export interface Reconciliation {
  breakdowns: number;
  turnsWithoutBreakdown: number;
  turns: number;
  categories: CategoryResidual[];
  r4: { checks: number; within2: number; maxAbsDiff: number; medianAbsDiff: number };
  /** Breakdown sub-fields against the viewer's blocks: all in-window, the current turn, earlier turns. */
  subFields?: { field: string; reported: number; all: number; current: number; earlier: number }[];
  /** Counts of the tool names the adapter treats specially. Other names are grouped, never printed. */
  toolNames?: Record<string, number>;
  /** History characters, reported against counted, by the turn number of the breakdown. */
  historyByTurn?: { turns: string; n: number; reported: number; counted: number }[];
  /** Lines whose envelope id repeats an earlier line of the same kind in the same file. */
  duplicateIds?: Record<string, number>;
}

export interface DoctorOptions {
  fs?: FsPort;
  limit?: number;
  now?: number;
  /** Called with each session's decoded main events, for part 2. */
  onSession?: (dir: string, events: Event[]) => void;
}

function bump(o: Record<string, number>, k: string, n = 1): void {
  o[k] = (o[k] ?? 0) + n;
}

function scanFile(fs: FsPort, path: string, r: DoctorReport, keyCounts: Map<string, KeyDrift>, sub?: string): Event[] {
  const buf = fs.readFile(path);
  if (!buf) return [];
  r.bytes += buf.length;
  const framer = new LineFramer();
  const lines = framer.push(buf);
  if (framer.pending > 0) r.partialLastLines += 1;
  const events: Event[] = [];
  for (const l of lines) {
    if (l.length === 0) continue;
    r.lines += 1;
    const d = decodeLine(l.bytes, { line: l.line, offset: l.offset, length: l.length }, sub);
    if (!d.ok) {
      r.malformedLines += 1;
      continue;
    }
    const ev = d.event;
    events.push(ev);
    const shape = keyShape(l.bytes);
    const type = shape?.type ?? "(none)";
    bump(r.eventTypes, type);
    if (ev.kind === "unknown" && ev.eventType !== "(none)") bump(r.unknownTypes, ev.eventType);
    for (const f of ev.missing ?? []) bump(r.missingFields, f);
    const read = READ_KEYS[type];
    if (shape && read) {
      for (const [k, t] of Object.entries(shape.keys)) {
        if (read.includes(k)) continue;
        const id = `${type}\u0000${k}\u0000${t}`;
        const e = keyCounts.get(id);
        if (e) e.count += 1;
        else keyCounts.set(id, { type, key: k, jsonType: t, count: 1 });
      }
    }
  }
  return events;
}

export function runDoctor(home: string, o: DoctorOptions = {}): DoctorReport {
  const fs = o.fs ?? nodeFs;
  const limit = Math.max(1, Math.min(o.limit ?? 150, 100_000));
  const all = listSessions(home, { fs, now: o.now ?? Date.now() });
  const newest = [...all].sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, limit);
  const r: DoctorReport = {
    adapter: ADAPTER_ID,
    generatedAt: new Date(o.now ?? Date.now()).toISOString(),
    sessionsFound: all.length,
    sessionsScanned: newest.length,
    files: { main: 0, child: 0 },
    lines: 0,
    bytes: 0,
    malformedLines: 0,
    partialLastLines: 0,
    eventTypes: {},
    unknownTypes: {},
    missingFields: {},
    newKeys: [],
    newSessionKeys: {},
  };
  const keyCounts = new Map<string, KeyDrift>();
  const known = new Set<string>(SESSION_JSON_KEYS);
  for (const s of newest) {
    const sj = fs.readFile(join(s.dir, "session.json"));
    if (sj) {
      try {
        const o2 = JSON.parse(sj.toString("utf8")) as unknown;
        if (o2 && typeof o2 === "object" && !Array.isArray(o2)) {
          for (const k of Object.keys(o2)) if (!known.has(k)) bump(r.newSessionKeys, k);
        }
      } catch {
        /* a broken session.json shows as a session with an empty header */
      }
    }
    r.files.main += 1;
    const events = scanFile(fs, s.messagesPath, r, keyCounts);
    for (const id of s.subExecutions) {
      r.files.child += 1;
      scanFile(fs, join(s.dir, "sub-executions", `${id}.jsonl`), r, keyCounts, id);
    }
    o.onSession?.(s.dir, events);
  }
  r.newKeys = [...keyCounts.values()].sort((a, b) => b.count - a.count || a.type.localeCompare(b.type) || a.key.localeCompare(b.key));
  return r;
}

const table = (rows: (string | number)[][]): string[] => {
  const widths = rows[0]!.map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)));
  return rows.map((r) => r.map((c, i) => (typeof c === "number" ? String(c).padStart(widths[i]!) : String(c).padEnd(widths[i]!))).join("  "));
};

const sorted = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

export function formatDoctor(r: DoctorReport): string {
  const out: string[] = [];
  out.push(`kcv doctor (${r.adapter}) at ${r.generatedAt}`);
  out.push(`sessions: ${r.sessionsScanned} scanned of ${r.sessionsFound} with a trace; files: ${r.files.main} main, ${r.files.child} child`);
  out.push(`lines: ${r.lines}; bytes: ${r.bytes}; malformed lines: ${r.malformedLines}; files ending in a partial line: ${r.partialLastLines}`);
  out.push("");
  out.push("Event types");
  out.push(...table([["type", "count"], ...sorted(r.eventTypes)]).map((l) => `  ${l}`));
  out.push("");
  out.push(`Unknown event types: ${Object.keys(r.unknownTypes).length ? "" : "none"}`);
  if (Object.keys(r.unknownTypes).length) out.push(...table([["type", "count"], ...sorted(r.unknownTypes)]).map((l) => `  ${l}`));
  out.push(`Missing required fields: ${Object.keys(r.missingFields).length ? "" : "none"}`);
  if (Object.keys(r.missingFields).length) out.push(...table([["field", "count"], ...sorted(r.missingFields)]).map((l) => `  ${l}`));
  out.push(`Payload keys the adapter does not read: ${r.newKeys.length ? "" : "none"}`);
  if (r.newKeys.length) out.push(...table([["type", "key", "json type", "count"], ...r.newKeys.map((k) => [k.type, k.key, k.jsonType, k.count])]).map((l) => `  ${l}`));
  out.push(`session.json keys the adapter does not read: ${Object.keys(r.newSessionKeys).length ? "" : "none"}`);
  if (Object.keys(r.newSessionKeys).length) out.push(...table([["key", "sessions"], ...sorted(r.newSessionKeys)]).map((l) => `  ${l}`));
  if (r.reconciliation) {
    const c = r.reconciliation;
    out.push("");
    out.push(`Reconciliation (R-11): ${c.breakdowns} breakdowns over ${c.turns} turns; ${c.turnsWithoutBreakdown} turns without a breakdown`);
    out.push(
      ...table([
        ["category", "breakdowns", "reported chars", "counted chars", "over-counted", "mean |residual|"],
        ...c.categories.map((x) => [x.category, x.breakdowns, x.reportedChars, x.countedChars, x.overCounted, Math.round(x.meanAbsResidual)]),
      ]).map((l) => `  ${l}`),
    );
    if (c.subFields) {
      out.push("  Sub-fields (characters summed over all breakdowns):");
      out.push(...table([["sub-field", "reported", "in window", "current turn", "earlier turns"], ...c.subFields.map((x) => [x.field, x.reported, x.all, x.current, x.earlier])]).map((l) => `    ${l}`));
    }
    if (c.historyByTurn) {
      out.push("  History by turn number of the breakdown:");
      out.push(...table([["turns", "breakdowns", "reported", "counted", "counted/reported"], ...c.historyByTurn.map((x) => [x.turns, x.n, x.reported, x.counted, x.reported ? Math.round((x.counted / x.reported) * 100) / 100 : 0])]).map((l) => `    ${l}`));
    }
    if (c.duplicateIds) out.push(`  Repeated envelope ids by kind: ${sorted(c.duplicateIds).map(([k, n]) => `${k} ${n}`).join(", ") || "none"}`);
    if (c.toolNames) out.push(`  Tool calls by adapter-relevant name: ${sorted(c.toolNames).map(([k, n]) => `${k} ${n}`).join(", ")}`);
    out.push(`R-4 formula against kiroInstructions: ${c.r4.checks} checks, ${c.r4.within2} within 2 characters, median |diff| ${c.r4.medianAbsDiff}, max |diff| ${c.r4.maxAbsDiff}`);
  }
  return out.join("\n") + "\n";
}
