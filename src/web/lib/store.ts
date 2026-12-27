// The UI state: one session's ledger as the stream delivers it, plus view settings.
// Stream events are queued and applied once per animation frame (T4.1).
import { useSyncExternalStore } from "react";
import { EMPTY_BROWSE, type BrowseFilters } from "./sessions.js";
import { isBad } from "../../core/ledger/consumers.js";
import { setNumberStyle, type NumberStyle } from "./format.js";
import type {
  ActivityItem,
  Block,
  BlockTypeDef,
  ConsumerMode,
  ConsumerTotals,
  Credits,
  Delta,
  Diagnostics,
  GroupId,
  Manifest,
  Marker,
  SessionHeader,
  Snapshot,
  StartupSnapshot,
  SubLedgerSummary,
  TurnSummary,
  UsagePoint,
  WindowState,
} from "../../core/types.js";

type StreamState = "idle" | "connecting" | "loading" | "live" | "stale" | "missing";

export interface Filters {
  types: string[];
  groups: string[];
  statuses: string[];
  turns: number[];
  /** "main", or a subExecutionId. Empty means every scope. */
  /** Sub-agent runs. Empty: the main session. */
  scopes: string[];
  text: string;
  showEvicted: boolean;
}

export const EMPTY_FILTERS: Filters = { types: [], groups: [], statuses: [], turns: [], scopes: [], text: "", showEvicted: false };

/** What the ranked list and the chart are narrowed to. */
export type Selection = { k: "group"; id: GroupId } | { k: "turn"; turn: number } | { k: "failed"; tool?: string };

export type DrawerTab = "startup" | "activity" | "blocks" | "turns" | "about";

/** One row of the ranked list. */
export interface RowRef {
  mode: ConsumerMode;
  id: string;
}

export interface SessionData {
  id: string;
  header: SessionHeader;
  window: WindowState;
  /** Window order, the order the server sent them in. */
  blocks: Block[];
  byId: Map<string, Block>;
  turns: TurnSummary[];
  credits: Credits | null;
  markers: Marker[];
  usage: UsagePoint[];
  activity: ActivityItem[];
  subLedgers: SubLedgerSummary[];
  diagnostics: Diagnostics;
  startup: StartupSnapshot | null;
  consumers: ConsumerTotals;
  manifestVersion: string;
  seq: number;
  /** performance.now() of the last applied delta that changed blocks. */
  lastChangeAt: number;
}

interface State {
  sessions: SessionHeader[];
  sessionsError?: string;
  currentId?: string;
  data?: SessionData;
  stream: StreamState;
  lastEventAt: number;
  progress?: { loadedBytes: number; totalBytes: number };
  manifest?: Manifest;
  types: Map<string, BlockTypeDef>;
  manifestError?: string;
  /** Viewer version and the kiro-cli version it was checked against, from /api/manifest. */
  viewerVersion?: string;
  checkedKiroCli?: string;
  /** The open block, from the route. */
  selectedId?: string;
  /** The open row of the ranked list, from the route. */
  selectedRow?: RowRef;
  /** The filter of the ranked list and the chart. */
  sel?: Selection;
  /** How the ranked list groups the blocks. */
  mode: ConsumerMode;
  /** The open tab of the details drawer. */
  drawer?: DrawerTab;
  /** Open sub-agent run, by subExecutionId. */
  subId?: string;
  /** The open sub-agent run's own ledger, from its stream (FR-14). */
  sub?: { id: string; blocks: Block[]; summary: SubLedgerSummary | null };
  filters: Filters;
  pickerOpen: boolean;
  /** Filters of the session list (FR-1). Kept in memory only. */
  browse: BrowseFilters;
  /** How token and character counts are shown. A display preference, kept in localStorage (D-63, D-113). */
  numberStyle: NumberStyle;
}

const NUMBER_STYLE_KEY = "kcv.numberStyle";

let state: State = {
  sessions: [],
  stream: "idle",
  lastEventAt: 0,
  types: new Map(),
  mode: "type",
  filters: EMPTY_FILTERS,
  pickerOpen: false,
  browse: EMPTY_BROWSE,
  numberStyle: initialNumberStyle(),
};

function initialNumberStyle(): NumberStyle {
  let v: string | null = null;
  try {
    v = globalThis.localStorage?.getItem(NUMBER_STYLE_KEY) ?? null;
  } catch {
    /* storage can be blocked; the default applies */
  }
  // "full" and "compact" are the names of raw and k before D-113.
  const s: NumberStyle = v === "raw" || v === "full" ? "raw" : v === "M" ? "M" : "k";
  setNumberStyle(s);
  return s;
}

export function chooseNumberStyle(s: NumberStyle): void {
  setNumberStyle(s);
  try {
    globalThis.localStorage?.setItem(NUMBER_STYLE_KEY, s);
  } catch {
    /* the choice still applies until the page reloads */
  }
  setState({ numberStyle: s });
}

const listeners = new Set<() => void>();

export function getState(): State {
  return state;
}

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)): void {
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state), () => sel(state));
}

/** Subscribes the caller to number-style changes, so formatted counts redraw. Call it in each panel that formats counts. */
export function useNumberStyle(): NumberStyle {
  return useStore((s) => s.numberStyle);
}

// ---------- applying stream events ----------

export type StreamEvent =
  | { kind: "snapshot"; data: Snapshot }
  | { kind: "delta"; data: Delta }
  | { kind: "progress"; data: { loadedBytes: number; totalBytes: number } }
  | { kind: "heartbeat"; data: { t: number; seq: number; live: SessionHeader["live"]; loading: boolean } };

function fromSnapshot(s: Snapshot): SessionData {
  return {
    id: s.session.id,
    header: s.session,
    window: s.window,
    blocks: s.blocks,
    byId: new Map(s.blocks.map((b) => [b.id, b])),
    turns: s.turns,
    credits: s.credits,
    markers: s.markers,
    usage: s.usage,
    activity: s.activity,
    subLedgers: s.subLedgers,
    diagnostics: s.diagnostics,
    startup: s.startup ?? null,
    consumers: s.consumers,
    manifestVersion: s.manifestVersion,
    seq: s.seq,
    lastChangeAt: performance.now(),
  };
}

function mergeBy<T, K>(list: T[], items: T[] | undefined, key: (t: T) => K): T[] {
  if (!items?.length) return list;
  const idx = new Map(list.map((t, i) => [key(t), i]));
  const out = list.slice();
  for (const it of items) {
    const i = idx.get(key(it));
    if (i === undefined) {
      idx.set(key(it), out.length);
      out.push(it);
    } else out[i] = it;
  }
  return out;
}

function applyDelta(d: SessionData, delta: Delta): SessionData {
  const next: SessionData = { ...d, seq: delta.seq };
  if (delta.added.length || delta.updated.length || delta.removed.length) {
    const byId = new Map(d.byId);
    for (const id of delta.removed) byId.delete(id);
    for (const b of delta.updated) {
      const prev = byId.get(b.id);
      if (prev) byId.set(b.id, { ...prev, ...b } as Block);
    }
    for (const b of delta.added) byId.set(b.id, b);
    const order = d.blocks.filter((b) => byId.has(b.id)).map((b) => byId.get(b.id)!);
    for (const b of delta.added) if (!d.byId.has(b.id)) order.push(b);
    next.byId = byId;
    next.blocks = order;
    next.lastChangeAt = performance.now();
  }
  if (delta.window) next.window = delta.window;
  if (delta.credits !== undefined) next.credits = delta.credits;
  if (delta.markers) next.markers = delta.markers;
  if (delta.diagnostics) next.diagnostics = delta.diagnostics;
  if (delta.startup !== undefined) next.startup = delta.startup;
  if (delta.consumers) next.consumers = delta.consumers;
  next.turns = mergeBy(d.turns, delta.turns, (t) => t.index);
  next.activity = mergeBy(d.activity, delta.activity, (a) => a.id);
  next.usage = mergeBy(d.usage, delta.usage, (u) => u.line).sort((a, b) => a.line - b.line);
  next.subLedgers = mergeBy(d.subLedgers, delta.subLedgers, (s) => s.subExecutionId);
  if (delta.session || delta.window || delta.credits !== undefined) {
    next.header = {
      ...d.header,
      ...delta.session,
      contextPct: next.window.usageKnown ? next.window.usagePercentage : null,
      credits: next.credits,
    };
  }
  return next;
}

let queue: StreamEvent[] = [];
let frame = 0;

/** Queue a stream event; the queue is applied in the next animation frame. */
export function enqueue(e: StreamEvent): void {
  queue.push(e);
  if (!frame) frame = requestAnimationFrame(flushQueue);
}

/** Drop the queued events: they belong to a stream that is closed. */
export function clearQueue(): void {
  queue = [];
}

function flushQueue(): void {
  frame = 0;
  const events = queue;
  queue = [];
  if (!events.length) return;
  let { data, stream, progress } = state;
  for (const e of events) {
    if (e.kind === "snapshot") {
      data = fromSnapshot(e.data);
      stream = "live";
      progress = undefined;
    } else if (e.kind === "delta" && data) {
      data = applyDelta(data, e.data);
      stream = "live";
    } else if (e.kind === "progress") {
      progress = e.data;
      if (!data) stream = "loading";
    } else if (e.kind === "heartbeat") {
      if (stream === "stale" || stream === "connecting") stream = data ? "live" : "loading";
      if (data && e.data.live !== data.header.live) data = { ...data, header: { ...data.header, live: e.data.live } };
    }
  }
  const patch: Partial<State> = { stream, lastEventAt: performance.now() };
  if (data) patch.data = data;
  patch.progress = progress;
  setState(patch);
}

// ---------- derived data ----------

function scopeKey(b: Block): string {
  return b.scope === "main" ? "main" : b.scope.subExecutionId;
}

/** Does a block pass the filter of the ranked list? */
export function inSelection(b: Block, sel: Selection | undefined): boolean {
  if (!sel) return true;
  if (sel.k === "group") return b.group === sel.id;
  if (sel.k === "turn") return b.turnIndex === sel.turn;
  return isBad(b) && (sel.tool === undefined || b.call?.tool === sel.tool);
}

/** Apply the filters. Totals elsewhere use the unfiltered list (AC-20). */
export function filterBlocks(blocks: Block[], f: Filters): Block[] {
  const text = f.text.trim().toLowerCase();
  const types = f.types.length ? new Set(f.types) : null;
  const groups = f.groups.length ? new Set(f.groups) : null;
  const statuses = f.statuses.length ? new Set(f.statuses) : null;
  const turns = f.turns.length ? new Set(f.turns) : null;
  const scopes = f.scopes.length ? new Set(f.scopes) : null;
  return blocks.filter(
    (b) =>
      (f.showEvicted || b.inWindow) &&
      (!types || types.has(b.type)) &&
      (!groups || groups.has(b.group)) &&
      (!statuses || statuses.has(b.status ?? "none")) &&
      (!turns || (b.turnIndex !== undefined && turns.has(b.turnIndex))) &&
      (!scopes || scopes.has(scopeKey(b))) &&
      (!text || b.title.toLowerCase().includes(text)),
  );
}

export function typeOf(types: Map<string, BlockTypeDef>, id: string): BlockTypeDef {
  return types.get(id) ?? { id, group: "other", category: "other", label: id, icon: "help", color: "#9ca3af" };
}
