// The UI state: one session's ledger as the stream delivers it, plus view settings.
// Stream events are queued and applied once per animation frame (T4.1).
import { useSyncExternalStore } from "react";
import { EMPTY_BROWSE, type BrowseFilters } from "./sessions.js";
import { setNumberStyle, type NumberStyle } from "./format.js";
import type { ActivityItem, Aspect, Block, BlockTypeDef, Credits, Delta, SessionHeader, Snapshot, SubLedgerSummary, TurnSummary, UsagePoint, WindowState } from "../../core/types.js";

type StreamState = "idle" | "connecting" | "loading" | "live" | "stale" | "missing";

/** What the whole page is narrowed to. Turn 0 is startup. */
export type Focus = { k: "part"; part: Aspect } | { k: "turn"; turn: number };

/** What the inspector shows. */
export type Sel =
  | { k: "block"; id: string }
  | { k: "req"; request: number }
  | { k: "turn"; turn: number }
  | { k: "part"; part: Aspect }
  | { k: "cell"; turn: number; part: Aspect }
  | { k: "figure"; id: "unused" | "failed" | "credits" }
  /** A sub-agent run, or one block of it. */
  | { k: "sub"; id: string; block?: string };

export type Theme = "auto" | "light" | "dark";

export interface SessionData {
  id: string;
  header: SessionHeader;
  window: WindowState;
  /** Window order, the order the server sent them in. */
  blocks: Block[];
  byId: Map<string, Block>;
  turns: TurnSummary[];
  credits: Credits | null;
  usage: UsagePoint[];
  activity: ActivityItem[];
  subLedgers: SubLedgerSummary[];
  seq: number;
  /** When the session last changed, in ms since 1970. */
  updatedAt: number;
}

interface State {
  sessions: SessionHeader[];
  sessionsError?: string;
  currentId?: string;
  data?: SessionData;
  stream: StreamState;
  lastEventAt: number;
  progress?: { loadedBytes: number; totalBytes: number };
  types: Map<string, BlockTypeDef>;
  manifestError?: string;
  /** Viewer version and the kiro-cli version it was checked against, from /api/manifest. */
  viewerVersion?: string;
  checkedKiroCli?: string;
  focus?: Focus;
  /** The open item, from the route. */
  sel?: Sel;
  /** Items that were open before, for Back. */
  hist: Sel[];
  /** The request that the page shows. Undefined: the latest one, which a live session moves. */
  replay?: number;
  /** The open sub-agent run's own ledger, from its stream (FR-14). */
  sub?: { id: string; blocks: Block[]; summary: SubLedgerSummary | null };
  pickerOpen: boolean;
  /** Filters of the session list (FR-1). Kept in memory only. */
  browse: BrowseFilters;
  numberStyle: NumberStyle;
  theme: Theme;
}

const NUMBER_STYLE_KEY = "kcv.numberStyle";
const THEME_KEY = "kcv.theme";

/** Display preferences only. Storage can be blocked; then the choice lasts until the page reloads. */
function readPref(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writePref(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    /* see readPref */
  }
}

let state: State = {
  sessions: [],
  stream: "idle",
  lastEventAt: 0,
  types: new Map(),
  hist: [],
  pickerOpen: false,
  browse: EMPTY_BROWSE,
  numberStyle: initialNumberStyle(),
  theme: initialTheme(),
};

function initialNumberStyle(): NumberStyle {
  // "raw" is the name of full before D-135.
  const v = readPref(NUMBER_STYLE_KEY);
  const s: NumberStyle = v === "raw" || v === "full" ? "full" : "short";
  setNumberStyle(s);
  return s;
}

function showTheme(t: Theme): void {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  if (t === "auto") delete root.dataset.theme;
  else root.dataset.theme = t;
}

function initialTheme(): Theme {
  const v = readPref(THEME_KEY);
  const t: Theme = v === "light" || v === "dark" ? v : "auto";
  showTheme(t);
  return t;
}

export function chooseNumberStyle(s: NumberStyle): void {
  setNumberStyle(s);
  writePref(NUMBER_STYLE_KEY, s);
  setState({ numberStyle: s });
}

export function chooseTheme(t: Theme): void {
  showTheme(t);
  writePref(THEME_KEY, t);
  setState({ theme: t });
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
    usage: s.usage,
    activity: s.activity,
    subLedgers: s.subLedgers,
    seq: s.seq,
    updatedAt: Date.parse(s.session.lastActivity),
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
    for (const b of delta.updated) if (byId.has(b.id)) byId.set(b.id, b as Block); // the server sends the whole block
    for (const b of delta.added) byId.set(b.id, b);
    const order = d.blocks.filter((b) => byId.has(b.id)).map((b) => byId.get(b.id)!);
    for (const b of delta.added) if (!d.byId.has(b.id)) order.push(b);
    next.byId = byId;
    next.blocks = order;
    next.updatedAt = Date.now();
  }
  if (delta.window) next.window = delta.window;
  if (delta.credits !== undefined) next.credits = delta.credits;
  next.turns = mergeBy(d.turns, delta.turns, (t) => t.index);
  next.activity = mergeBy(d.activity, delta.activity, (a) => a.id);
  if (delta.usage) next.usage = mergeBy(d.usage, delta.usage, (u) => u.line).sort((a, b) => a.line - b.line);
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

export function typeOf(types: Map<string, BlockTypeDef>, id: string): BlockTypeDef {
  return types.get(id) ?? { id, group: "other", category: "other", label: id, icon: "help", color: "#9ca3af" };
}
