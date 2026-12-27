// Snapshots and deltas from ledger views. A delta carries only what changed since the last one:
// blocks by id, and turns, activity, usage points and sub-ledgers by key (the client merges them).
import type { LedgerView } from "../core/ledger/ledger.js";
import type { Block, Delta, HeaderMeta, SessionHeader, Snapshot } from "../core/types.js";

const key = (b: unknown) => JSON.stringify(b);

export interface Sent {
  session: string;
  blocks: Map<string, string>;
  inWindow: Map<string, boolean>;
  window: string;
  turns: Map<number, string>;
  activity: Map<string, string>;
  usage: Map<number, string>;
  subs: Map<string, string>;
  markers: string;
  credits: string;
  diagnostics: string;
  startup: string;
  consumers: string;
}

export function metaOf(h: SessionHeader): HeaderMeta {
  return { title: h.title, agent: h.agent, model: h.model, effort: h.effort, workspace: h.workspace };
}

export function remember(v: LedgerView, meta: HeaderMeta): Sent {
  return {
    session: key(meta),
    blocks: new Map(v.blocks.map((b) => [b.id, key(b)])),
    inWindow: new Map(v.blocks.map((b) => [b.id, b.inWindow])),
    window: key(v.window),
    turns: new Map(v.turns.map((t) => [t.index, key(t)])),
    activity: new Map(v.activity.map((a) => [a.id, key(a)])),
    usage: new Map(v.usage.map((u) => [u.line, key(u)])),
    subs: new Map(v.subLedgers.map((s) => [s.subExecutionId, key(s)])),
    markers: key(v.markers),
    credits: key(v.credits),
    diagnostics: key(v.diagnostics),
    startup: key(v.startup),
    consumers: key(v.consumers),
  };
}

export function snapshotOf(header: SessionHeader, v: LedgerView, manifestVersion: string, seq: number): Snapshot {
  return {
    session: header,
    window: v.window,
    blocks: v.blocks,
    turns: v.turns,
    credits: v.credits,
    markers: v.markers,
    usage: v.usage,
    activity: v.activity,
    subLedgers: v.subLedgers,
    diagnostics: v.diagnostics,
    startup: v.startup,
    consumers: v.consumers,
    manifestVersion,
    seq,
  };
}

function changed<T, K>(items: T[], idOf: (t: T) => K, prev: Map<K, string>): T[] {
  const out: T[] = [];
  for (const t of items) if (prev.get(idOf(t)) !== key(t)) out.push(t);
  return out;
}

/** The delta from `prev` to `v`, or null when nothing changed. */
export function diff(prev: Sent, v: LedgerView, meta: HeaderMeta, seq: number): Delta | null {
  const added: Block[] = [];
  const updated: Block[] = [];
  const evicted: string[] = [];
  const seen = new Set<string>();
  for (const b of v.blocks) {
    seen.add(b.id);
    const before = prev.blocks.get(b.id);
    if (before === undefined) added.push(b);
    else if (before !== key(b)) {
      updated.push(b);
      if (prev.inWindow.get(b.id) && !b.inWindow) evicted.push(b.id);
    }
  }
  const removed = [...prev.blocks.keys()].filter((id) => !seen.has(id));
  const d: Delta = { seq, added, updated, evicted, removed };
  let any = added.length + updated.length + removed.length > 0;
  if (key(meta) !== prev.session) {
    d.session = meta;
    any = true;
  }
  if (key(v.window) !== prev.window) {
    d.window = v.window;
    any = true;
  }
  const turns = changed(v.turns, (t) => t.index, prev.turns);
  if (turns.length) {
    d.turns = turns;
    any = true;
  }
  const activity = changed(v.activity, (a) => a.id, prev.activity);
  if (activity.length) {
    d.activity = activity;
    any = true;
  }
  const usage = changed(v.usage, (u) => u.line, prev.usage);
  if (usage.length) {
    d.usage = usage;
    any = true;
  }
  const subs = changed(v.subLedgers, (s) => s.subExecutionId, prev.subs);
  if (subs.length) {
    d.subLedgers = subs;
    any = true;
  }
  if (key(v.markers) !== prev.markers) {
    d.markers = v.markers;
    any = true;
  }
  if (key(v.credits) !== prev.credits) {
    d.credits = v.credits;
    any = true;
  }
  if (key(v.diagnostics) !== prev.diagnostics) {
    d.diagnostics = v.diagnostics;
    any = true;
  }
  if (key(v.startup) !== prev.startup) {
    d.startup = v.startup;
    any = true;
  }
  if (key(v.consumers) !== prev.consumers) {
    d.consumers = v.consumers;
    any = true;
  }
  return any ? d : null;
}
