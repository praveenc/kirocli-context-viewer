// What the page shows: the session as of one request. Every panel reads this, so a replay moves the
// figures, the findings, the turns and the table together.
import { createContext, useContext, useMemo, type JSX, type ReactNode } from "react";
import { isCallBlock } from "../../core/ledger/consumers.js";
import { findingsOf, type Finding } from "../../core/ledger/findings.js";
import { activityOf, blocksAt, childrenOf, seenAt, stepsOf, type Child, type Step } from "../../core/ledger/moment.js";
import { aspectOf } from "../../core/manifest/aspect.js";
import type { Aspect, Block, BlockTypeDef, TurnSummary } from "../../core/types.js";
import { topBlocks } from "./chart.js";
import type { NumberStyle } from "./format.js";
import { open } from "./nav.js";
import { typeOf, useStore, type SessionData } from "./store.js";

export type EventKind = "skill" | "tools" | "sub" | "file" | "compact" | "failed" | "denied";

export interface Event {
  kind: EventKind;
  block: Block;
}

interface Cell {
  tokens: number;
  blocks: Block[];
  failed: number;
  denied: number;
}

export interface TurnRow {
  turn: number;
  summary?: TurnSummary;
  prompt: string;
  /** Tokens in the window after the turn. */
  to: number;
  pct: number;
  added: number;
  addedBy: Map<Aspect, number>;
  credits: number | null;
  requests: number;
  tools: { ok: number; failed: number; denied: number; other: number };
}

/** What does not depend on the replay position. */
interface Base {
  data: SessionData;
  types: Map<string, BlockTypeDef>;
  steps: Step[];
  partOf(b: Block): Aspect;
  partOfType(type: string): Aspect;
  /** The turn of a block: 0 for startup, -1 when Kiro CLI does not tell. */
  turnOf(b: Block): number;
  labelOf(b: Block): string;
  events: Map<number, Event[]>;
  /** The largest block of each request. */
  top: Map<number, Block>;
  /** The blocks of one call: the call and its result. */
  byCall: Map<string, Block[]>;
}

export interface Moment extends Base {
  /** The step on show. */
  r: number;
  step: Step;
  latest: boolean;
  /** Blocks in the window, with their size then. */
  now: Block[];
  /** Main blocks that existed, also those that left the window. */
  seen: Block[];
  /** The block as it is on show, or as it is today when it is not in the window. */
  block(id: string): Block | undefined;
  parts: Map<Aspect, number>;
  rows: TurnRow[];
  cells: Map<number, Map<Aspect, Cell>>;
  findings: Finding[];
  /** What is inside a block. Absent when Kiro CLI does not record it. */
  children: Map<string, Child[]>;
  unused: { block: Block; items: Child[]; tokens: number }[];
  /** Failed and denied calls, and the tokens that they and their results hold. */
  bad: Block[];
  badTokens: number;
  numbers: NumberStyle;
}

export const turnName = (t: number): string => (t > 0 ? `Turn ${t}` : t === 0 ? "Startup" : "No turn");

function baseOf(data: SessionData, types: Map<string, BlockTypeDef>): Base {
  const steps = stepsOf(data.usage, data.window, data.blocks, types);
  const parts = new Map<string, Aspect>();
  const partOfType = (type: string): Aspect => {
    let p = parts.get(type);
    if (!p) parts.set(type, (p = aspectOf(typeOf(types, type))));
    return p;
  };
  const startup = new Set([...types.values()].filter((t) => t.group === "always-on").map((t) => t.category));
  const events = new Map<number, Event[]>();
  const byCall = new Map<string, Block[]>();
  const runs = new Set<unknown>();
  for (const b of data.blocks) {
    if (b.scope !== "main") continue;
    if (b.call) byCall.set(b.call.id, [...(byCall.get(b.call.id) ?? []), b]);
    const add = (kind: EventKind): void => {
      const r = b.request ?? 0;
      const list = events.get(r);
      if (list) list.push({ kind, block: b });
      else events.set(r, [{ kind, block: b }]);
    };
    const call = isCallBlock(b);
    if (call && (b.status === "failed" || b.status === "denied")) add(b.status);
    else if (b.type === "subagent.exchange") {
      // The task and the answer are two blocks of one run.
      const run = b.meta.subExecutionId ?? b.call?.id ?? b.id;
      if (!runs.has(run)) add("sub");
      runs.add(run);
    }
    else if (b.type === "skill.body") add("skill");
    else if (b.type === "tools.loaded_specs") add("tools");
    else if (b.type === "attached_file") add("file");
    else if (b.type === "compaction.summary") add("compact");
  }
  return {
    data,
    types,
    steps,
    partOfType,
    partOf: (b) => partOfType(b.type),
    turnOf: (b) => (b.request === 0 || b.id === "unattributed:always-on" || (b.type === "unattributed" && startup.has(b.category)) ? 0 : (b.turnIndex ?? steps[b.request ?? -1]?.turn ?? -1)),
    labelOf: (b) => typeOf(types, b.type).label,
    events,
    top: topBlocks(data.blocks.filter((b) => b.scope === "main")),
    byCall,
  };
}

function rowsOf(base: Base, r: number, latest: boolean, seen: Block[]): TurnRow[] {
  const { steps, data } = base;
  const rows = new Map<number, TurnRow>();
  const turns = new Map(data.turns.map((t) => [t.index, t]));
  for (let i = 0; i <= r; i++) {
    const s = steps[i]!;
    const turn = i === 0 ? 0 : s.turn;
    let row = rows.get(turn);
    if (!row) {
      const summary = turns.get(turn);
      row = { turn, prompt: turn ? (summary?.prompt ?? "") : "System prompt, tool schemas, skills and steering", to: 0, pct: 0, added: 0, addedBy: new Map(), credits: null, requests: 0, tools: { ok: 0, failed: 0, denied: 0, other: 0 } };
      if (summary) row.summary = summary;
      rows.set(turn, row);
    }
    row.to = s.used;
    row.pct = s.pct;
    row.added += s.added;
    for (const [type, v] of Object.entries(s.addedBy)) {
      const p = base.partOfType(type);
      row.addedBy.set(p, (row.addedBy.get(p) ?? 0) + v);
    }
    if (i > 0) row.requests += 1;
    const credits = i > 0 ? data.usage[i - 1]?.credits : undefined;
    if (credits != null) row.credits = (row.credits ?? 0) + credits;
  }
  // A turn that has ended has Kiro CLI's own figure, or none (spec section 8). Until then the requests add up.
  for (const row of rows.values()) if (row.summary && !row.summary.live && (latest || steps[r + 1]!.turn !== row.turn)) row.credits = row.summary.credits;
  for (const b of seen) {
    if (!isCallBlock(b)) continue;
    const t = rows.get(base.turnOf(b))?.tools;
    if (!t) continue;
    if (b.status === "ok" || b.status === "failed" || b.status === "denied") t[b.status] += 1;
    else t.other += 1;
  }
  return [...rows.values()].sort((a, b) => a.turn - b.turn);
}

function momentOf(base: Base, replay: number | undefined, numbers: NumberStyle): Moment {
  const { data, steps } = base;
  const last = steps.length - 1;
  const r = Math.min(replay ?? last, last);
  const latest = r === last;
  const step = steps[r]!;
  const now = blocksAt(data.blocks, step, latest);
  const seen = seenAt(data.blocks, step);
  const did = activityOf(seen);
  const byId = new Map(now.map((b) => [b.id, b]));
  const parts = new Map<Aspect, number>();
  const cells = new Map<number, Map<Aspect, Cell>>();
  const children = new Map<string, Child[]>();
  const unused: Moment["unused"] = [];
  let badTokens = 0;
  for (const b of now) {
    const p = base.partOf(b);
    const t = base.turnOf(b);
    parts.set(p, (parts.get(p) ?? 0) + b.tokens);
    let row = cells.get(t);
    if (!row) cells.set(t, (row = new Map()));
    let cell = row.get(p);
    if (!cell) row.set(p, (cell = { tokens: 0, blocks: [], failed: 0, denied: 0 }));
    cell.tokens += b.tokens;
    cell.blocks.push(b);
    if (b.call && (b.status === "failed" || b.status === "denied")) {
      badTokens += b.tokens;
      if (isCallBlock(b)) cell[b.status] += 1;
    }
    const inside = childrenOf(b, did);
    if (!inside) continue;
    children.set(b.id, inside);
    const items = inside.filter((c) => c.unused);
    if (items.length) unused.push({ block: b, items, tokens: items.reduce((s, c) => s + c.tokens, 0) });
  }
  return {
    ...base,
    r,
    step,
    latest,
    now,
    seen,
    block: (id) => byId.get(id) ?? data.byId.get(id),
    parts,
    rows: rowsOf(base, r, latest, seen),
    cells,
    findings: findingsOf(now, did, step.used, data.window.hasBreakdown),
    children,
    unused: unused.sort((a, b) => b.tokens - a.tokens),
    bad: seen.filter((b) => isCallBlock(b) && (b.status === "failed" || b.status === "denied")),
    badTokens,
    numbers,
  };
}

const Ctx = createContext<Moment | null>(null);

export function MomentProvider({ data, children }: { data: SessionData; children: ReactNode }): JSX.Element {
  const types = useStore((s) => s.types);
  const replay = useStore((s) => s.replay);
  const numbers = useStore((s) => s.numberStyle);
  const base = useMemo(() => baseOf(data, types), [data, types]);
  // The number style is part of the value, so a change redraws every panel.
  const moment = useMemo(() => momentOf(base, replay, numbers), [base, replay, numbers]);
  return <Ctx.Provider value={moment}>{children}</Ctx.Provider>;
}

export function useMoment(): Moment {
  const m = useContext(Ctx);
  if (!m) throw new Error("useMoment needs a MomentProvider");
  return m;
}

export const openBlock = (m: Moment, b: Block): void => open({ k: "block", id: b.id }, { k: "turn", turn: m.turnOf(b) });
export const openRequest = (m: Moment, request: number): void => open({ k: "req", request }, { k: "turn", turn: m.steps[request]?.turn ?? 0 });
export const openTurn = (turn: number): void => open({ k: "turn", turn }, { k: "turn", turn });

/** Largest first. */
export const bySize = (a: Block, b: Block): number => b.tokens - a.tokens;
