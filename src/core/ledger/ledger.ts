// The ledger: events to blocks, anchors, epochs, turns, credits (spec section 7, ledger contract).
//
// `reduce(state, event)` applies one event to a ledger state that the caller owns and returns it.
// The state is updated in place so that one event costs O(1) and a 50,000-block session loads in
// seconds (decision D-28). `view(state)` is a pure function of the state: it computes the displayed
// tokens and percentages (contract section 8.2), which depend on every block, once per call.
import type { Breakdown, Event, SessionMeta } from "../adapter/events.js";
import { matchType, type CompiledManifest, type MatchView } from "../manifest/index.js";
import { DEFAULT_RATIO, estimatorFor, type TokenEstimator } from "../tokens/index.js";
import type {
  ActivityItem,
  Block,
  BlockStatus,
  BlockTypeDef,
  CallInfo,
  CategoryId,
  CategoryState,
  ConsumerTotals,
  Credits,
  Diagnostics,
  GroupId,
  GroupTokens,
  Marker,
  MediaState,
  Provenance,
  Residual,
  StartupSnapshot,
  SubLedgerSummary,
  TurnSummary,
  UsagePoint,
  WindowState,
} from "../types.js";
import { CATEGORY_IDS } from "../types.js";
import { consumerTotals } from "./consumers.js";
import { IGNORED_TOOLS, callStatus, hookTrigger, resultStatus, toolName } from "./derive.js";

/** Group of the unattributed block of each category (contract section 5). */
export const UNATTRIBUTED_GROUP: Record<CategoryId, GroupId> = {
  kiroInstructions: "always-on",
  toolSpecs: "always-on",
  mcpTools: "always-on",
  skillsIndex: "always-on",
  agentsIndex: "always-on",
  powersIndex: "always-on",
  steering: "always-on",
  memory: "always-on",
  workspace: "always-on",
  skills: "on-demand",
  attachedFiles: "on-demand",
  history: "conversation",
  toolIO: "tool-io",
  other: "other",
};

/** Category blocks made from a breakdown (contract section 4). */
const CATEGORY_BLOCKS: Partial<Record<CategoryId, { id: string; type: string }>> = {
  kiroInstructions: { id: "kiroInstructions:system", type: "system.instructions" },
  toolSpecs: { id: "toolSpecs:builtin", type: "tools.builtin_specs" },
  mcpTools: { id: "mcpTools:mcp", type: "tools.mcp_specs" },
  skillsIndex: { id: "skillsIndex:index", type: "index.skills" },
  agentsIndex: { id: "agentsIndex:index", type: "index.agents" },
  powersIndex: { id: "powersIndex:index", type: "index.powers" },
  memory: { id: "memory:memory", type: "memory" },
  workspace: { id: "workspace:workspace", type: "workspace" },
  attachedFiles: { id: "attachedFiles:files", type: "attached_file" },
};

const ALWAYS_ON_PLACEHOLDER = "unattributed:always-on";
const SINCE_ANCHOR = "unattributed:since-anchor";
const CHILD_RATIO = DEFAULT_RATIO;
/** Token differences below this are floating-point noise, not unexplained usage. */
const EPS = 1e-6;

interface Rec {
  id: string;
  type: string;
  group: GroupId;
  category: CategoryId;
  title: string;
  chars: number;
  charsProv: Provenance;
  status?: BlockStatus;
  turnIndex?: number;
  requestIndex?: number;
  timestamp?: string;
  inWindow: boolean;
  /** Main-file line the block was made on. */
  line: number;
  file: string;
  ref?: { file: string; byteOffset: number; byteLength: number };
  meta: Record<string, string | number | boolean>;
  /** Session-wide request number (main file only). */
  request?: number;
  /** Shared by a call block and its result block, so a reason set by the result reaches both. */
  call?: CallInfo;
  hash?: string;
  /** Value of `Lines.clock` when the block last entered the window index (see `anchorOf`). */
  entered?: number;
  /** Anchored value a(b) of an unattributed block, set at the last allocation. Other blocks use `anchorOf`. */
  a?: number;
}

interface CallRec {
  blockId: string;
  status: BlockStatus;
  reason?: string;
  tool: string;
  toolName: string;
  server?: string;
  skill?: string;
  turn: number;
  activity?: ActivityItem;
  info: CallInfo;
}

interface TurnRec {
  index: number;
  turnId?: string;
  startedAt?: string;
  endedAt?: string;
  stopReason?: string;
  status?: string;
  credits: number | null;
  requests: number;
  usageLines: number;
  elapsedMs?: number;
  approvalWaitMs: number;
  lastU: number | null;
  ended: boolean;
}

interface SubRec {
  startId?: string;
  agent: string;
  status: BlockStatus;
  turnIndex: number;
  completed: boolean;
}

interface Anchor {
  T: number;
  r: number;
  total: number;
  line: number;
  R: Map<CategoryId, number>;
}

/**
 * The in-window blocks of one category, without its `unattributed:<c>` block, with their summed
 * chars (F_c in contract section 8.1). Kept up to date on every change so that a breakdown does not
 * scan every block of the session (#65). `intChars` sums only integer chars, which is exact in any
 * order; while a block with fractional chars is in the set, `fractional` > 0 and F_c is summed the
 * slow way, in block order, as before.
 */
interface CatIndex {
  recs: Set<Rec>;
  intChars: number;
  fractional: number;
  /** Chars per group, split into the part that the last allocation anchored and the part made since. */
  groups: Map<GroupId, { anchored: number; free: number }>;
}

/**
 * The last allocation of a category: a(b) = chars(b) / denom * K for each block that was in the
 * window then (contract 8.1). Stored once per category instead of on each block, so a breakdown
 * does not touch every block (#65); `anchorOf` computes a(b) when the view needs it. A block's
 * chars change only through `setChars`, which re-stamps it, so chars(b) is the value it had then.
 */
interface Alloc {
  at: number;
  denom: number;
  K: number;
  /** The category had exactly one block and no unattributed block. */
  sole: boolean;
}

/** Block-making state shared by the main ledger and each child ledger. */
interface Lines {
  recs: Map<string, Rec>;
  calls: Map<string, CallRec>;
  skipped: Set<string>;
  /** In-window blocks by category (see CatIndex). Change `inWindow` and `chars` only through `put`, `setChars` and `evict`. */
  inWin: Map<CategoryId, CatIndex>;
  /** Blocks whose id starts with `steering:`, in or out of the window. */
  steering: Set<Rec>;
  /** Calls in `calls` whose status is pending, so turn_end does not scan every call. */
  pendingCalls: Set<CallRec>;
  alloc: Map<CategoryId, Alloc>;
  /** Ticks at each index entry and each allocation: a block is anchored when it entered before its category's last allocation. */
  clock: number;
  /** The last call that started, for hooks (they carry no call id). */
  lastCall?: CallRec;
  /** Hook blocks that wait for the next call of the turn: a hook that runs before a tool. */
  waitingHooks: Rec[];
}

export interface LedgerState {
  manifest: CompiledManifest;
  estimator: TokenEstimator;
  session: SessionMeta;
  main: Lines;
  children: Map<string, Lines>;
  S: number;
  sizeProv: Provenance;
  B: Anchor | null;
  U: number | null;
  seqU: number;
  placeholderArmed: boolean;
  alwaysOnPlaceholder: boolean;
  epoch: number;
  residuals: Residual[];
  overCounted: Set<CategoryId>;
  media?: MediaState;
  cur: number;
  open: boolean;
  turns: TurnRec[];
  firstModel: Map<number, string>;
  firstAgent: Map<number, string>;
  pending: Map<string, { ts?: string; turn: number }>;
  subs: Map<string, SubRec>;
  markers: Marker[];
  prevModel?: string;
  prevAgent?: string;
  activity: ActivityItem[];
  usage: UsagePoint[];
  credits: Credits | null;
  /** `creditSplit.main` at the last usage point, and whether a split came after it (request credits, D-66). */
  mainAtPoint: number;
  splitSincePoint: boolean;
  diag: Diagnostics;
  envLine: Map<string, number>;
  lastNoteChars: number;
  sessionStarts: number;
  anchorTs?: string;
  lastTs?: string;
  /** Set once, at the first anchor after the always-on split (FR-11). */
  startup: StartupSnapshot | null;
}

const emptyLines = (): Lines => ({ recs: new Map(), calls: new Map(), skipped: new Set(), inWin: new Map(), steering: new Set(), pendingCalls: new Set(), alloc: new Map(), clock: 0, waitingHooks: [] });

export function emptyDiagnostics(): Diagnostics {
  return { lines: 0, malformedLines: 0, unknownTypes: {}, missingFields: {}, eventTypes: {} };
}

export interface LedgerOptions {
  manifest: CompiledManifest;
  session: SessionMeta;
  estimator?: TokenEstimator;
}

export function createLedger(o: LedgerOptions): LedgerState {
  const ws = o.manifest.manifest.windowSizes ?? {};
  const fromTable = o.session.model ? ws[o.session.model] : undefined;
  return {
    manifest: o.manifest,
    estimator: o.estimator ?? estimatorFor(o.session.model),
    session: o.session,
    main: emptyLines(),
    children: new Map(),
    S: o.session.windowTokens ?? fromTable ?? 1_000_000,
    // kiro-cli wrote the size: reported. The manifest's model table: derived (#44). Neither: estimated.
    sizeProv: o.session.windowTokens ? "reported" : fromTable ? "derived" : "estimated",
    B: null,
    U: null,
    seqU: -1,
    placeholderArmed: false,
    alwaysOnPlaceholder: false,
    epoch: 0,
    residuals: [],
    overCounted: new Set(),
    cur: 0,
    open: false,
    turns: [],
    firstModel: new Map(),
    firstAgent: new Map(),
    pending: new Map(),
    subs: new Map(),
    markers: [],
    activity: [],
    usage: [],
    credits: null,
    mainAtPoint: 0,
    splitSincePoint: false,
    diag: emptyDiagnostics(),
    envLine: new Map(),
    lastNoteChars: 0,
    sessionStarts: 0,
    startup: null,
  };
}

// ---------- helpers ----------

function typeDef(st: LedgerState, id: string): BlockTypeDef {
  const d = st.manifest.byId.get(id);
  if (d) return d;
  return { id, group: "other", category: "other", label: id, icon: "help", color: "#9ca3af" };
}

function classify(st: LedgerState, view: MatchView, fallback: string): BlockTypeDef {
  return matchType(st.manifest, view) ?? typeDef(st, fallback);
}

const cut = (s: string, n = 120) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function turnFor(st: LedgerState): number {
  return st.open ? st.cur : st.cur + 1;
}

function currentTurn(st: LedgerState): TurnRec | undefined {
  return st.open ? st.turns[st.cur - 1] : undefined;
}

function fileKey(ev: Event): string {
  return ev.subExecutionId ? `s/${ev.subExecutionId}` : "m";
}

function blockId(ev: Event): string {
  return `${fileKey(ev)}:${ev.pos.offset}`;
}

function refOf(ev: Event): Rec["ref"] {
  return { file: fileKey(ev), byteOffset: ev.pos.offset, byteLength: ev.pos.length };
}

function newRec(st: LedgerState, ev: Event, def: BlockTypeDef, chars: number, title: string, opts: { id?: string; turn?: boolean; startup?: boolean } = {}): Rec {
  const r: Rec = {
    id: opts.id ?? blockId(ev),
    type: def.id,
    group: def.group,
    category: def.category,
    title: cut(title || def.label),
    chars: Math.max(0, chars),
    charsProv: "derived",
    inWindow: true,
    line: ev.subExecutionId ? -1 : ev.pos.line,
    file: fileKey(ev),
    ref: refOf(ev),
    meta: {},
  };
  if (ev.pos.timestamp) r.timestamp = ev.pos.timestamp;
  if (opts.turn !== false && !ev.subExecutionId) {
    r.turnIndex = turnFor(st);
    const t = currentTurn(st);
    if (t) r.requestIndex = t.usageLines + 1;
  }
  // Each request ends with a usage point, so a new block belongs to the request after the last point.
  // An always-on block that is there before the first point loaded at startup.
  if (!ev.subExecutionId) r.request = opts.startup || (opts.turn === false && st.usage.length === 0) ? 0 : st.usage.length + 1;
  return r;
}

function linesOf(st: LedgerState, ev: Event): Lines {
  if (!ev.subExecutionId) return st.main;
  let l = st.children.get(ev.subExecutionId);
  if (!l) {
    l = emptyLines();
    st.children.set(ev.subExecutionId, l);
  }
  return l;
}

function groupChars(idx: CatIndex, g: GroupId): { anchored: number; free: number } {
  let c = idx.groups.get(g);
  if (!c) {
    c = { anchored: 0, free: 0 };
    idx.groups.set(g, c);
  }
  return c;
}

// The index holds every in-window block except unattributed ones, which allocate() manages itself.
function enter(lines: Lines, r: Rec): void {
  if (r.id.startsWith("unattributed:")) return;
  let idx = lines.inWin.get(r.category);
  if (!idx) {
    idx = { recs: new Set(), intChars: 0, fractional: 0, groups: new Map() };
    lines.inWin.set(r.category, idx);
  }
  idx.recs.add(r);
  r.entered = ++lines.clock;
  groupChars(idx, r.group).free += r.chars;
  if (Number.isInteger(r.chars)) idx.intChars += r.chars;
  else idx.fractional += 1;
}

function leave(lines: Lines, r: Rec): void {
  const idx = lines.inWin.get(r.category);
  if (!idx?.recs.delete(r)) return;
  const al = lines.alloc.get(r.category);
  const part = groupChars(idx, r.group);
  if (al && r.entered !== undefined && r.entered <= al.at) part.anchored -= r.chars;
  else part.free -= r.chars;
  if (Number.isInteger(r.chars)) idx.intChars -= r.chars;
  else idx.fractional -= 1;
}

function put(lines: Lines, r: Rec): Rec {
  const old = lines.recs.get(r.id);
  if (old) {
    leave(lines, old);
    lines.steering.delete(old);
  }
  lines.recs.set(r.id, r);
  if (r.inWindow) enter(lines, r);
  if (r.id.startsWith("steering:")) lines.steering.add(r);
  return r;
}

/** Set a block's chars and bring it (back) into the window. */
function setChars(lines: Lines, r: Rec, chars: number): void {
  if (r.inWindow) leave(lines, r);
  r.chars = chars;
  r.inWindow = true;
  if (lines.recs.get(r.id) === r) enter(lines, r);
}

/** Keep `pendingCalls` in step with a call's status. */
function syncPending(lines: Lines, call: CallRec): void {
  if (call.status === "pending") lines.pendingCalls.add(call);
  else lines.pendingCalls.delete(call);
}

/** a(b) and the sole flag of an in-window main block, or undefined when it is not anchored. */
function anchorOf(lines: Lines, r: Rec): { a: number; sole: boolean } | undefined {
  if (!r.inWindow) return undefined;
  if (r.a !== undefined) return { a: r.a, sole: false };
  const al = lines.alloc.get(r.category);
  if (!al || r.entered === undefined || r.entered > al.at) return undefined;
  return { a: al.denom > 0 ? (r.chars / al.denom) * al.K : 0, sole: al.sole };
}

/** F_c: summed chars of the in-window blocks of `c`, without `unattributed:<c>`. */
function countedChars(lines: Lines, c: CategoryId): number {
  const idx = lines.inWin.get(c);
  if (!idx) return 0;
  if (idx.fractional === 0) return idx.intChars;
  let F = 0;
  for (const r of lines.recs.values()) if (r.inWindow && r.category === c && r.id !== `unattributed:${c}`) F += r.chars;
  return F;
}

function trackAgent(st: LedgerState, ev: Event, agentMode: string | undefined): void {
  if (!agentMode || ev.subExecutionId) return;
  const t = turnFor(st);
  if (!st.firstAgent.has(t)) st.firstAgent.set(t, agentMode);
  if (st.prevAgent !== undefined && st.prevAgent !== agentMode) {
    st.markers.push({ kind: "agent", from: st.prevAgent, to: agentMode, turnIndex: t, line: ev.pos.line });
  }
  st.prevAgent = agentMode;
}

function trackModel(st: LedgerState, ev: Event, model: string | undefined): void {
  if (!model || ev.subExecutionId) return;
  const t = turnFor(st);
  if (!st.firstModel.has(t)) st.firstModel.set(t, model);
  if (st.prevModel !== undefined && st.prevModel !== model) {
    st.markers.push({ kind: "model", from: st.prevModel, to: model, turnIndex: t, line: ev.pos.line });
  }
  st.prevModel = model;
}

function activity(st: LedgerState, ev: Event, item: Omit<ActivityItem, "id" | "line" | "turnIndex">): ActivityItem | undefined {
  if (ev.subExecutionId) return undefined;
  const a: ActivityItem = { id: `a${st.activity.length}`, line: ev.pos.line, turnIndex: turnFor(st), ...item };
  if (ev.pos.timestamp) a.timestamp = ev.pos.timestamp;
  st.activity.push(a);
  return a;
}

function evict(lines: Lines, r: Rec): void {
  if (r.inWindow) leave(lines, r);
  r.inWindow = false;
}

// ---------- breakdown and allocation (contract section 8.1) ----------

function allocate(st: LedgerState, cats: Iterable<CategoryId>): void {
  const B = st.B;
  if (!B) return;
  for (const c of cats) {
    const R = B.R.get(c) ?? 0;
    const K = B.total > 0 ? (R / B.total) * B.T : 0;
    const n = st.main.inWin.get(c)?.recs.size ?? 0;
    const F = countedChars(st.main, c);
    const uid = `unattributed:${c}`;
    let ua: Rec | undefined;
    if (F < R) {
      ua = st.main.recs.get(uid);
      if (!ua) {
        const def = typeDef(st, "unattributed");
        ua = {
          id: uid,
          type: def.id,
          group: UNATTRIBUTED_GROUP[c],
          category: c,
          title: `Unattributed ${c}`,
          chars: 0,
          charsProv: "derived",
          inWindow: true,
          line: B.line,
          file: "m",
          meta: {},
        };
        st.main.recs.set(uid, ua);
      }
      ua.chars = R - F;
      ua.inWindow = true;
    } else {
      st.main.recs.delete(uid);
    }
    const denom = Math.max(R, F);
    // Every in-window block of c is anchored by this allocation; anchorOf reads it.
    st.main.alloc.set(c, { at: ++st.main.clock, denom, K, sole: n === 1 && !ua });
    for (const g of st.main.inWin.get(c)?.groups.values() ?? []) {
      g.anchored += g.free;
      g.free = 0;
    }
    if (ua) ua.a = denom > 0 ? (ua.chars / denom) * K : 0;
    if (F > R) st.overCounted.add(c);
    else st.overCounted.delete(c);
  }
}

export const emptyGroups = (): GroupTokens => ({ "always-on": 0, "on-demand": 0, conversation: 0, "tool-io": 0, other: 0 });

/**
 * Tokens per group right after a usage point or a breakdown: what `view()` would add up to, without
 * a pass over the blocks (O(categories), D-105). No block is fresh then (contract section 8.2). Sums
 * go through the estimator as one number, which is exact for an estimator that is linear in chars.
 */
function groupTokens(st: LedgerState): GroupTokens {
  const lines = st.main;
  const out = emptyGroups();
  const free = emptyGroups();
  const groups = Object.keys(out) as GroupId[];
  const ratio = st.B ? st.B.r : DEFAULT_RATIO;
  for (const [c, idx] of lines.inWin) {
    const al = lines.alloc.get(c);
    for (const [g, chars] of idx.groups) {
      if (al && al.denom > 0) out[g] += (chars.anchored / al.denom) * al.K;
      free[g] += chars.free;
    }
  }
  for (const c of CATEGORY_IDS) {
    const ua = lines.recs.get(`unattributed:${c}`);
    if (ua?.inWindow) out[ua.group] += ua.a ?? 0;
  }
  let P = 0;
  for (const g of groups) {
    free[g] = Math.max(0, st.estimator.estimate(free[g], { ratio, model: st.session.model }));
    P += free[g];
  }
  if (st.U === null) {
    for (const g of groups) out[g] += free[g];
    return out;
  }
  const T = (st.U / 100) * st.S;
  if (!st.B) {
    for (const g of groups) out[g] = P > T && P > 0 ? (free[g] * T) / P : free[g];
    out["always-on"] += Math.max(0, T - P);
    return out;
  }
  const A = groups.reduce((s, g) => s + out[g], 0);
  if (T >= A) {
    if (P > 0) for (const g of groups) out[g] += (free[g] * (T - A)) / P;
    else if (T - A > EPS) out.conversation += T - A;
    return out;
  }
  const AO = out["always-on"];
  for (const g of groups) {
    if (g === "always-on") out[g] = T >= AO ? AO : T;
    else out[g] = T >= AO && A > AO ? (out[g] * (T - AO)) / (A - AO) : 0;
  }
  return out;
}

function upsertCategoryBlock(st: LedgerState, cat: CategoryId, chars: number, line: number, meta: Record<string, number>): void {
  const spec = CATEGORY_BLOCKS[cat];
  if (!spec) return;
  let r = st.main.recs.get(spec.id);
  if (!r) {
    if (chars <= 0) return;
    const def = typeDef(st, spec.type);
    r = { id: spec.id, type: def.id, group: def.group, category: cat, title: def.label, chars, charsProv: "reported", inWindow: true, line, file: "m", meta: {}, request: 0 };
    put(st.main, r);
  }
  setChars(st.main, r, Math.max(0, chars));
  r.charsProv = "reported";
  Object.assign(r.meta, meta);
}

function applyBreakdown(st: LedgerState, b: Breakdown, ev: Event): void {
  const line = ev.pos.line;
  // kiro-cli writes the breakdown percentage equal to the last contextUsage value. When the field
  // is missing, use that value; with no value at all the breakdown cannot anchor tokens, so skip it.
  const pct = b.usagePercentage ?? st.U;
  if (pct === null) return;
  b = { ...b, usagePercentage: pct };
  if (b.sizeTokens > 0) {
    st.S = b.sizeTokens;
    st.sizeProv = "reported";
  }
  st.U = b.usagePercentage as number;
  st.seqU = line;
  st.alwaysOnPlaceholder = false;
  st.main.recs.delete(ALWAYS_ON_PLACEHOLDER);
  if (ev.pos.timestamp) st.anchorTs = ev.pos.timestamp;
  const T = ((b.usagePercentage as number) / 100) * st.S;
  const R = new Map<CategoryId, number>();
  const known = new Set<string>(CATEGORY_IDS);
  for (const [name, c] of Object.entries(b.categories)) if (known.has(name)) R.set(name as CategoryId, c.chars);
  st.B = { T, r: T > 0 && b.totalChars > 0 ? b.totalChars / T : DEFAULT_RATIO, total: b.totalChars, line, R };
  st.media = { ...b.media };
  for (const [cat, chars] of R) {
    if (cat === "kiroInstructions" && st.sessionStarts > 0) continue;
    const c = b.categories[cat];
    const meta: Record<string, number> = {};
    if (c?.count !== undefined) meta.count = c.count;
    for (const [k, v] of Object.entries(c?.sub ?? {})) meta[k] = v;
    upsertCategoryBlock(st, cat, chars, line, meta);
  }
  // Categories to allocate: the reported ones, then any with an in-window block or an
  // unattributed block left from an earlier breakdown. Only reported categories can create an
  // unattributed block, so the order of the others does not matter.
  const cats = new Set<CategoryId>(R.keys());
  for (const [c, idx] of st.main.inWin) if (idx.recs.size > 0) cats.add(c);
  for (const c of CATEGORY_IDS) if (st.main.recs.has(`unattributed:${c}`)) cats.add(c);
  allocate(st, cats);
  st.residuals = [...R.keys()].map((c) => ({
    category: c,
    reported: R.get(c) ?? 0,
    counted: countedChars(st.main, c),
  }));
  const t = currentTurn(st) ?? st.turns[st.cur - 1];
  if (t) t.lastU = b.usagePercentage as number;
  // The breakdown splits the figure of the last usage point, so that point gets the better split.
  const point = st.usage.at(-1);
  if (point && point.turnIndex === turnFor(st) && !point.placeholder) point.groups = groupTokens(st);
}

// ---------- the startup budget (FR-11) ----------

/**
 * A creditSplit that no usage point followed before the turn summary belongs to the turn's last
 * request: add its rise to that point (D-66). kiro-cli 3.14 writes the split before each point, so
 * this only matters for other writers.
 */
function settleTrailingSplit(st: LedgerState): void {
  if (!st.splitSincePoint || !st.credits) return;
  const last = st.usage.at(-1);
  if (!last || last.turnIndex !== turnFor(st)) return;
  const rise = Math.max(0, Math.round((st.credits.main - st.mainAtPoint) * 1e6) / 1e6);
  last.credits = Math.round(((last.credits ?? 0) + rise) * 1e6) / 1e6;
  st.mainAtPoint = st.credits.main;
  st.splitSincePoint = false;
}

/** Copy the always-on blocks once there is both a split (session_start) and an anchor (breakdown). */
function captureStartup(st: LedgerState, ev: Event): void {
  if (st.startup || !st.B || st.sessionStarts === 0) return;
  const v = view(st);
  st.startup = {
    line: ev.pos.line,
    turnIndex: st.cur,
    usagePercentage: v.window.usagePercentage,
    blocks: v.blocks.filter((b) => b.inWindow && b.scope === "main" && b.group === "always-on"),
  };
}

// ---------- the reducer ----------

function lineBlockForSteering(st: LedgerState, lines: Lines, ev: Event, d: { id: string; displayName: string; scope: string; chars: number | null; hash?: string }): void {
  if (d.chars === null) return;
  const id = `steering:${d.id}`;
  if (lines.recs.has(id)) return;
  const def = classify(st, { event: "steering_doc", scope: d.scope }, d.scope === "workspace" ? "steering.workspace" : "steering.global");
  const r = newRec(st, ev, def, d.chars, d.displayName, { id, turn: false });
  r.meta.docId = d.id;
  if (d.hash) r.hash = d.hash;
  put(lines, r);
}

/**
 * Link a hook run to the nearest tool call of its turn. Kiro CLI records no such link, so the UI
 * labels it as inferred (D-106). A hook that names a trigger outside tool use gets no link.
 */
function linkHook(lines: Lines, r: Rec, trigger: string | undefined): void {
  if (trigger) r.meta.trigger = trigger;
  if (trigger && !/ToolUse$/i.test(trigger)) return;
  const last = lines.lastCall && lines.lastCall.turn === (r.turnIndex ?? 0) ? lines.lastCall : undefined;
  if (last && !(trigger && /^pre/i.test(trigger) && last.status !== "pending")) r.meta.causedBy = last.blockId;
  else lines.waitingHooks.push(r);
}

export function reduce(st: LedgerState, ev: Event): LedgerState {
  const lines = linesOf(st, ev);
  const child = Boolean(ev.subExecutionId);
  st.diag.lines += 1;
  const typeKey = ev.kind === "unknown" ? ev.eventType : ev.kind;
  st.diag.eventTypes[typeKey] = (st.diag.eventTypes[typeKey] ?? 0) + 1;
  for (const f of ev.missing ?? []) st.diag.missingFields[f] = (st.diag.missingFields[f] ?? 0) + 1;
  if (ev.pos.timestamp) st.lastTs = ev.pos.timestamp;
  if (!child) {
    if (ev.pos.envId !== undefined && !st.envLine.has(ev.pos.envId)) st.envLine.set(ev.pos.envId, ev.pos.line);
  }

  switch (ev.kind) {
    case "agent_note":
      if (!child) st.lastNoteChars = ev.chars;
      break;

    case "user": {
      if (!child && ev.opensTurn) {
        st.cur += 1;
        st.open = true;
        const t: TurnRec = { index: st.cur, credits: null, requests: -1, usageLines: 0, approvalWaitMs: 0, lastU: null, ended: false };
        if (ev.pos.timestamp) t.startedAt = ev.pos.timestamp;
        st.turns.push(t);
        st.main.waitingHooks = [];
      }
      trackAgent(st, ev, ev.agentMode);
      const def = classify(st, { event: "user", synthetic: ev.synthetic, images: ev.images }, ev.synthetic ? "user.synthetic" : "user.prompt");
      const r = put(lines, newRec(st, ev, def, ev.chars, ev.title));
      if (ev.images) r.meta.images = ev.images;
      if (ev.documents) r.meta.documents = ev.documents;
      break;
    }

    case "assistant": {
      trackModel(st, ev, ev.model);
      trackAgent(st, ev, ev.agentMode);
      const fallback = ev.op === "Reasoning" ? "assistant.reasoning" : ev.op === "Summary" ? "compaction.summary" : "assistant.response";
      const def = classify(st, { event: "assistant", op: ev.op }, fallback);
      const r = put(lines, newRec(st, ev, def, ev.chars, ev.title));
      if (ev.model) r.meta.model = ev.model;
      break;
    }

    case "tool_call": {
      if (IGNORED_TOOLS.has(ev.toolName)) {
        lines.skipped.add(ev.callId);
        break;
      }
      trackAgent(st, ev, ev.agentMode);
      const { tool, server } = toolName(ev);
      const pre = callStatus(ev);
      const view: MatchView = { event: "tool_call", tool, toolName: ev.toolName };
      if (server) view.server = server;
      const def = classify(st, view, "tool.call");
      const r = put(lines, newRec(st, ev, def, ev.argsChars, `${tool} ${ev.summary}`.trim()));
      r.status = pre.status;
      r.meta.tool = tool;
      if (server) r.meta.server = server;
      if (pre.reason) r.meta.reason = pre.reason;
      const info: CallInfo = { id: r.id, tool, target: ev.summary };
      if (server) info.server = server;
      if (pre.reason) info.reason = pre.reason;
      if (ev.loads) info.loads = ev.loads;
      r.call = info;
      if (ev.hash) r.hash = ev.hash;
      for (const h of lines.waitingHooks) h.meta.causedBy = r.id;
      lines.waitingHooks = [];
      const call: CallRec = { blockId: r.id, status: pre.status, tool, toolName: ev.toolName, turn: r.turnIndex ?? 0, info };
      lines.lastCall = call;
      if (pre.reason) call.reason = pre.reason;
      if (server) call.server = server;
      if (ev.skill) call.skill = ev.skill.name;
      const a = activity(st, ev, { kind: "tool", tool, status: pre.status, blockId: r.id });
      if (a) call.activity = a;
      const old = lines.calls.get(ev.callId);
      if (old) lines.pendingCalls.delete(old);
      lines.calls.set(ev.callId, call);
      syncPending(lines, call);
      break;
    }

    case "tool_result": {
      if (lines.skipped.has(ev.callId)) break;
      trackAgent(st, ev, ev.agentMode);
      const call = lines.calls.get(ev.callId);
      const tool = call?.tool ?? "(unknown tool)";
      const out = resultStatus(call?.status ?? "pending", ev);
      const skillLoad = Boolean(call?.skill) && out.status === "ok";
      const view: MatchView = { event: "tool_result", tool, toolName: call?.toolName ?? "", skillLoad, success: out.status === "ok" };
      if (call?.server) view.server = call.server;
      const def = classify(st, view, "tool.result");
      const title = skillLoad ? `Skill: ${call?.skill}` : `${tool} result`;
      const r = put(lines, newRec(st, ev, def, ev.chars, title));
      r.status = out.status;
      if (call) r.call = call.info;
      if (ev.hash) r.hash = ev.hash;
      r.meta.tool = tool;
      if (call?.server) r.meta.server = call.server;
      if (skillLoad && call?.skill !== undefined) r.meta.skill = call.skill;
      if (out.reason) r.meta.reason = out.reason;
      if (ev.exitCode !== undefined) r.meta.exitCode = ev.exitCode;
      if (ev.durationMs !== undefined) r.meta.durationMs = ev.durationMs;
      if (ev.images) r.meta.images = ev.images;
      // The content route links the spill file only when it exists, so a file written later still links.
      if (ev.spillName) r.meta.spill = ev.spillName;
      if (call) {
        call.status = out.status;
        syncPending(lines, call);
        if (out.reason) {
          call.reason = out.reason;
          call.info.reason = out.reason;
        }
        const cb = lines.recs.get(call.blockId);
        if (cb) {
          cb.status = out.status;
          if (out.reason) cb.meta.reason = out.reason;
        }
        if (call.activity) call.activity.status = out.status;
        if (skillLoad && call.skill !== undefined) call.info.skill = call.skill;
        if (skillLoad) activity(st, ev, { kind: "skill", name: call.skill ?? "", blockId: r.id });
      }
      break;
    }

    case "pending_interaction":
      if (!child) st.pending.set(ev.callId, ev.pos.timestamp ? { ts: ev.pos.timestamp, turn: turnFor(st) } : { turn: turnFor(st) });
      break;

    case "interaction_resolved": {
      if (child) break;
      const p = st.pending.get(ev.callId);
      st.pending.delete(ev.callId);
      const t = p ? st.turns[p.turn - 1] : undefined;
      if (p?.ts && ev.pos.timestamp && t) {
        const w = Date.parse(ev.pos.timestamp) - Date.parse(p.ts);
        if (Number.isFinite(w) && w > 0) t.approvalWaitMs += w;
      }
      break;
    }

    case "context_usage": {
      if (child) break;
      const t = currentTurn(st);
      if (t) t.usageLines += 1;
      let credits: number | null = null;
      if (st.splitSincePoint && st.credits) {
        credits = Math.max(0, Math.round((st.credits.main - st.mainAtPoint) * 1e6) / 1e6);
        st.mainAtPoint = st.credits.main;
        st.splitSincePoint = false;
      }
      const point: UsagePoint = { line: ev.pos.line, turnIndex: turnFor(st), usagePercentage: ev.usagePercentage, placeholder: false, credits, groups: emptyGroups() };
      if (ev.pos.timestamp) point.timestamp = ev.pos.timestamp;
      if (st.placeholderArmed) {
        st.placeholderArmed = false;
        if (ev.usagePercentage === 20) {
          point.usagePercentage = null;
          point.placeholder = true;
          point.groups = groupTokens(st);
          st.usage.push(point);
          break;
        }
      }
      st.usage.push(point);
      st.U = ev.usagePercentage;
      st.seqU = ev.pos.line;
      if (ev.pos.timestamp) st.anchorTs = ev.pos.timestamp;
      if (!st.B) st.alwaysOnPlaceholder = true;
      point.groups = groupTokens(st);
      if (t) t.lastU = ev.usagePercentage;
      break;
    }

    case "credit_split":
      if (!child) {
        st.credits = { main: ev.main, delegated: ev.delegated, auxiliary: ev.auxiliary, total: ev.main + ev.delegated + ev.auxiliary };
        st.splitSincePoint = true;
      }
      break;

    case "turn_start": {
      const t = currentTurn(st);
      if (t && ev.executionId) t.turnId = ev.executionId;
      break;
    }

    case "turn_end": {
      if (child) break;
      const t = currentTurn(st);
      if (t) {
        if (ev.stopReason) t.stopReason = ev.stopReason;
        if (ev.pos.timestamp) t.endedAt = ev.pos.timestamp;
        t.ended = true;
        for (const call of st.main.pendingCalls) {
          if (call.turn !== t.index) continue;
          call.status = "missing";
          st.main.pendingCalls.delete(call);
          const cb = st.main.recs.get(call.blockId);
          if (cb) cb.status = "missing";
          if (call.activity) call.activity.status = "missing";
        }
      }
      st.open = false;
      break;
    }

    case "usage_summary": {
      if (child) break;
      settleTrailingSplit(st);
      const t = currentTurn(st) ?? st.turns[st.cur - 1];
      if (t) {
        t.credits = ev.credits;
        if (ev.requests >= 0) t.requests = ev.requests;
        if (ev.elapsedMs !== undefined) t.elapsedMs = ev.elapsedMs;
        if (ev.status) t.status = ev.status;
      }
      if (ev.breakdown) {
        applyBreakdown(st, ev.breakdown, ev);
        captureStartup(st, ev);
      }
      break;
    }

    case "steering_inclusion":
      for (const d of ev.docs) {
        activity(st, ev, { kind: "steering", name: d.displayName || d.id });
        lineBlockForSteering(st, lines, ev, d);
      }
      break;

    case "hook": {
      const def = classify(st, { event: "hook", name: ev.name }, "hook");
      const r = put(lines, newRec(st, ev, def, 0, `Hook: ${ev.name}`));
      r.meta.hook = ev.name;
      if (ev.actionType) r.meta.actionType = ev.actionType;
      if (ev.status) r.meta.hookStatus = ev.status;
      linkHook(lines, r, hookTrigger(ev.name));
      const a: Omit<ActivityItem, "id" | "line" | "turnIndex"> = { kind: "hook", name: ev.name, blockId: r.id };
      if (ev.status) a.status = ev.status;
      activity(st, ev, a);
      break;
    }

    case "session_start": {
      if (child) break;
      st.sessionStarts += 1;
      // The first one describes what was there from the start; a later one follows an agent change.
      const startup = st.sessionStarts === 1;
      const listed = new Set<string>();
      const instructions = Math.max(
        0,
        ev.contentChars - ev.steeringFiles.reduce((s, f) => s + f.chars, 0) - ev.learningsChars - ev.knowledgeChars + st.lastNoteChars,
      );
      const sysDef = typeDef(st, "system.instructions");
      let sys = st.main.recs.get("kiroInstructions:system");
      if (!sys) {
        sys = newRec(st, ev, sysDef, instructions, sysDef.label, { id: "kiroInstructions:system", turn: false, startup });
        put(st.main, sys);
      }
      setChars(st.main, sys, instructions);
      sys.charsProv = "derived";
      sys.ref = refOf(ev);
      for (const d of ev.steeringDocuments) {
        const id = `steering:${d.id}`;
        listed.add(id);
        if (d.chars === null) continue;
        const def = classify(st, { event: "steering_doc", scope: d.scope }, d.scope === "workspace" ? "steering.workspace" : "steering.global");
        const existing = st.main.recs.get(id);
        if (existing) {
          setChars(st.main, existing, d.chars);
          if (d.hash) existing.hash = d.hash;
        } else {
          const r = newRec(st, ev, def, d.chars, d.displayName, { id, turn: false, startup });
          r.meta.docId = d.id;
          if (d.hash) r.hash = d.hash;
          put(st.main, r);
        }
      }
      const fileDef = typeDef(st, "resource.agent_file");
      for (const f of ev.steeringFiles) {
        const id = `steering:${f.uri}`;
        listed.add(id);
        const existing = st.main.recs.get(id);
        if (existing) {
          setChars(st.main, existing, f.chars);
          existing.charsProv = "reported";
        } else {
          const r = newRec(st, ev, fileDef, f.chars, f.name, { id, turn: false, startup });
          r.charsProv = "reported";
          r.meta.uri = f.uri;
          put(st.main, r);
        }
      }
      if (st.sessionStarts > 1) {
        for (const r of st.main.steering) {
          if (!listed.has(r.id) && r.inWindow) evict(st.main, r);
        }
      }
      if (st.B) allocate(st, ["kiroInstructions", "steering"]);
      captureStartup(st, ev);
      break;
    }

    case "tombstone": {
      if (child) break;
      const L = ev.effectiveFrom !== undefined ? st.envLine.get(ev.effectiveFrom) : undefined;
      if (ev.tombstone === "summarization") {
        const before = L ?? ev.pos.line;
        // The index holds exactly the in-window blocks that are not unattributed.
        for (const idx of st.main.inWin.values()) {
          for (const r of idx.recs) if ((r.group === "conversation" || r.group === "tool-io") && r.line >= 0 && r.line < before) evict(st.main, r);
        }
        st.main.recs.delete("unattributed:history");
        st.main.recs.delete("unattributed:toolIO");
        st.epoch += 1;
        st.U = null;
        st.placeholderArmed = true;
        activity(st, ev, { kind: "compaction" });
      } else if (ev.tombstone === "checkpoint_revert") {
        if (L !== undefined) {
          for (const idx of st.main.inWin.values()) {
            for (const r of idx.recs) if (r.group !== "always-on" && r.line >= L && r.line <= ev.pos.line) evict(st.main, r);
          }
        }
        activity(st, ev, { kind: "revert" });
      }
      break;
    }

    case "sub_agent_start": {
      if (child) break;
      const def = classify(st, { event: "sub_agent_start", agent: ev.agent }, "subagent.exchange");
      const r = put(lines, newRec(st, ev, def, ev.chars, `To ${ev.agent}: ${ev.title}`));
      r.status = "pending";
      r.meta.subExecutionId = ev.subId;
      r.meta.agent = ev.agent;
      const prev = st.subs.get(ev.subId);
      st.subs.set(ev.subId, { ...(prev ?? {}), startId: r.id, agent: ev.agent, status: "pending", turnIndex: r.turnIndex ?? 1, completed: false });
      activity(st, ev, { kind: "subagent_start", agent: ev.agent, subExecutionId: ev.subId, blockId: r.id });
      break;
    }

    case "sub_agent_complete": {
      if (child) break;
      const sub = st.subs.get(ev.subId);
      const agent = sub?.agent ?? "unknown";
      const status: BlockStatus = ev.status === "success" ? "ok" : "failed";
      const def = classify(st, { event: "sub_agent_complete", agent }, "subagent.exchange");
      const r = put(lines, newRec(st, ev, def, ev.chars, `From ${agent}`));
      r.status = status;
      r.meta.subExecutionId = ev.subId;
      r.meta.agent = agent;
      if (sub) {
        sub.status = status;
        sub.completed = true;
        const sb = sub.startId ? lines.recs.get(sub.startId) : undefined;
        if (sb) sb.status = status;
      } else {
        st.subs.set(ev.subId, { agent, status, turnIndex: r.turnIndex ?? 1, completed: true });
      }
      activity(st, ev, { kind: "subagent_end", agent, status, subExecutionId: ev.subId, blockId: r.id });
      break;
    }

    case "unknown": {
      if (ev.eventType !== "(none)") st.diag.unknownTypes[ev.eventType] = (st.diag.unknownTypes[ev.eventType] ?? 0) + 1;
      const def = classify(st, { event: "unknown", eventType: ev.eventType }, "unknown");
      const r = put(lines, newRec(st, ev, def, ev.chars, `Unknown event: ${ev.eventType}`));
      r.meta.eventType = ev.eventType;
      break;
    }

    case "metadata":
    case "session_event":
      break;
  }
  return st;
}

/** Count a line that is not valid JSON. */
export function noteMalformed(st: LedgerState): void {
  st.diag.lines += 1;
  st.diag.malformedLines += 1;
}

// ---------- the view (contract sections 8.2 to 8.4) ----------

export interface LedgerView {
  window: WindowState;
  blocks: Block[];
  turns: TurnSummary[];
  credits: Credits | null;
  markers: Marker[];
  usage: UsagePoint[];
  activity: ActivityItem[];
  subLedgers: SubLedgerSummary[];
  children: Record<string, Block[]>;
  diagnostics: Diagnostics;
  startup: StartupSnapshot | null;
  consumers: ConsumerTotals;
}

function toBlock(r: Rec, tokens: number, S: number, used: number, tokensProv: Provenance, scope: Block["scope"]): Block {
  const b: Block = {
    id: r.id,
    type: r.type,
    group: r.group,
    category: r.category,
    title: r.title,
    chars: r.chars,
    tokens,
    pctOfWindow: scope === "main" && S > 0 ? (tokens / S) * 100 : 0,
    pctOfUsed: used > 0 ? (tokens / used) * 100 : 0,
    provenance: { chars: r.charsProv, tokens: tokensProv },
    inWindow: r.inWindow,
    scope,
    meta: { ...r.meta },
  };
  if (r.status !== undefined) b.status = r.status;
  if (r.turnIndex !== undefined) b.turnIndex = r.turnIndex;
  if (r.requestIndex !== undefined) b.requestIndex = r.requestIndex;
  if (r.request !== undefined && scope === "main") b.request = r.request;
  if (r.timestamp !== undefined) b.timestamp = r.timestamp;
  if (r.ref) b.ref = { ...r.ref };
  if (r.call) b.call = { ...r.call };
  if (r.hash) b.hash = r.hash;
  return b;
}

function placeholderRec(id: string, group: GroupId, category: CategoryId, title: string, line: number): Rec {
  return { id, type: "unattributed", group, category, title, chars: 0, charsProv: "estimated", inWindow: true, line, file: "m", meta: {} };
}

export function view(st: LedgerState): LedgerView {
  const S = st.S;
  const ratio = st.B ? st.B.r : DEFAULT_RATIO;
  const est = (chars: number) => st.estimator.estimate(chars, { ratio, model: st.session.model });
  const recs = [...st.main.recs.values()];
  const tok = new Map<string, number>();
  const inWin = recs.filter((r) => r.inWindow);
  const known = st.U !== null;
  const T = known ? (st.U! / 100) * S : 0;
  const extra: Rec[] = [];

  const anc = new Map<Rec, { a: number; sole: boolean }>();
  for (const r of inWin) {
    const x = anchorOf(st.main, r);
    if (x) anc.set(r, x);
  }
  const aOf = (r: Rec) => anc.get(r)!.a;
  const anchored = inWin.filter((r) => anc.has(r));
  const free = inWin.filter((r) => !anc.has(r));
  const covered = known ? free.filter((r) => r.line < st.seqU) : [];
  const fresh = known ? free.filter((r) => r.line >= st.seqU) : free;
  for (const r of fresh) tok.set(r.id, est(r.chars));

  if (!known) {
    for (const r of anchored) tok.set(r.id, aOf(r));
    if (st.alwaysOnPlaceholder && !st.B) {
      const p = placeholderRec(ALWAYS_ON_PLACEHOLDER, "always-on", "kiroInstructions", "Always-on, not yet split", -1);
      extra.push(p);
      tok.set(p.id, 0);
    }
  } else if (st.B) {
    const A = anchored.reduce((s, r) => s + aOf(r), 0);
    const Pc = covered.reduce((s, r) => s + est(r.chars), 0);
    if (T >= A) {
      for (const r of anchored) tok.set(r.id, aOf(r));
      for (const r of covered) tok.set(r.id, Pc > 0 ? (est(r.chars) * (T - A)) / Pc : 0);
      if (Pc === 0 && T - A > EPS) {
        const p = placeholderRec(SINCE_ANCHOR, "conversation", "history", "Not yet attributed since the last breakdown", st.seqU);
        extra.push(p);
        tok.set(p.id, T - A);
      }
    } else {
      for (const r of covered) tok.set(r.id, 0);
      const AO = anchored.filter((r) => r.group === "always-on").reduce((s, r) => s + aOf(r), 0);
      const D = A - AO;
      for (const r of anchored) {
        if (r.group === "always-on") tok.set(r.id, T >= AO ? aOf(r) : AO > 0 ? (aOf(r) * T) / AO : 0);
        else tok.set(r.id, T >= AO && D > 0 ? (aOf(r) * (T - AO)) / D : 0);
      }
    }
  } else {
    const Pc = covered.reduce((s, r) => s + est(r.chars), 0);
    const p = placeholderRec(ALWAYS_ON_PLACEHOLDER, "always-on", "kiroInstructions", "Always-on, not yet split", -1);
    extra.push(p);
    if (Pc <= T) {
      for (const r of covered) tok.set(r.id, est(r.chars));
      tok.set(p.id, T - Pc);
    } else {
      for (const r of covered) tok.set(r.id, Pc > 0 ? (est(r.chars) * T) / Pc : 0);
      tok.set(p.id, 0);
    }
  }

  let used = known ? T : 0;
  if (!known) for (const r of [...inWin, ...extra]) used += tok.get(r.id) ?? 0;

  const blocks: Block[] = [];
  for (const r of [...recs, ...extra]) {
    const tokens = r.inWindow ? (tok.get(r.id) ?? 0) : 0;
    const prov: Provenance = anc.get(r)?.sole ? "derived" : "estimated";
    blocks.push(toBlock(r, tokens, S, used, prov, "main"));
  }

  const groups = emptyGroups();
  const sums = new Map(CATEGORY_IDS.map((id) => [id, { chars: 0, tokens: 0 }]));
  for (const b of blocks) {
    if (!b.inWindow) continue;
    groups[b.group] += b.tokens;
    const s = sums.get(b.category)!;
    s.tokens += b.tokens;
    if (b.id !== `unattributed:${b.category}` && b.id !== ALWAYS_ON_PLACEHOLDER && b.id !== SINCE_ANCHOR) s.chars += b.chars;
  }

  // categories
  const cats: CategoryState[] = CATEGORY_IDS.map((id) => {
    const { chars, tokens } = sums.get(id)!;
    const reported = st.B?.R.get(id) ?? 0;
    return {
      id,
      reportedChars: reported,
      countedChars: chars,
      tokens,
      percentOfUsed: used > 0 ? (tokens / used) * 100 : 0,
      overCounted: st.overCounted.has(id),
    };
  });

  const anchorAge = st.anchorTs && st.lastTs ? Math.max(0, Date.parse(st.lastTs) - Date.parse(st.anchorTs)) : 0;
  const window: WindowState = {
    sizeTokens: S,
    sizeProvenance: st.sizeProv,
    usedTokens: used,
    usagePercentage: known ? st.U! : S > 0 ? (used / S) * 100 : 0,
    usageKnown: known,
    usedProvenance: known ? "derived" : "estimated",
    anchorAgeMs: Number.isFinite(anchorAge) ? anchorAge : 0,
    epoch: st.epoch,
    hasBreakdown: st.B !== null,
    groups,
    categories: cats,
    residuals: st.residuals.map((r) => ({ ...r })),
  };
  if (st.media) window.media = { ...st.media };

  // turns
  const turns: TurnSummary[] = [];
  let prevModel = st.session.model;
  let prevAgent = st.session.agent;
  const toolsByTurn = new Map<number, TurnSummary["tools"]>();
  for (const c of st.main.calls.values()) {
    let n = toolsByTurn.get(c.turn);
    if (!n) {
      n = { total: 0, ok: 0, failed: 0, denied: 0, cancelled: 0, missing: 0, pending: 0 };
      toolsByTurn.set(c.turn, n);
    }
    n.total += 1;
    n[c.status] += 1;
  }
  for (const t of st.turns) {
    const model = st.firstModel.get(t.index) ?? prevModel;
    const agent = st.firstAgent.get(t.index) ?? prevAgent;
    prevModel = model;
    prevAgent = agent;
    const tools = { ...(toolsByTurn.get(t.index) ?? { total: 0, ok: 0, failed: 0, denied: 0, cancelled: 0, missing: 0, pending: 0 }) };
    const s: TurnSummary = {
      index: t.index,
      credits: t.credits,
      requests: t.requests >= 0 ? t.requests : t.usageLines,
      requestsProvenance: t.requests >= 0 ? "reported" : "derived",
      model,
      agent,
      approvalWaitMs: t.approvalWaitMs,
      contextPct: t.lastU,
      tools,
      live: !t.ended,
    };
    if (t.turnId) s.turnId = t.turnId;
    if (t.startedAt) s.startedAt = t.startedAt;
    if (t.endedAt) s.endedAt = t.endedAt;
    if (t.stopReason) s.stopReason = t.stopReason;
    if (t.status) s.status = t.status;
    if (t.elapsedMs !== undefined) s.elapsedMs = t.elapsedMs;
    turns.push(s);
  }

  // children (R-9)
  const children: Record<string, Block[]> = {};
  const subLedgers: SubLedgerSummary[] = [];
  const childEst = (chars: number) => st.estimator.estimate(chars, { ratio: CHILD_RATIO, model: "" });
  const ids = new Set<string>([...st.children.keys(), ...st.subs.keys()]);
  for (const id of ids) {
    const lines = st.children.get(id);
    const sub = st.subs.get(id);
    const agent = sub?.agent ?? "unknown";
    const scope = { subExecutionId: id, agent };
    const crecs = lines ? [...lines.recs.values()] : [];
    const total = crecs.reduce((s, r) => s + childEst(r.chars), 0);
    const list: Block[] = [];
    let model = "";
    for (const r of crecs) {
      if (!model && typeof r.meta.model === "string") model = r.meta.model;
      const b = toBlock(r, childEst(r.chars), S, total, "estimated", scope);
      if (!r.id.startsWith("steering:")) b.turnIndex = sub?.turnIndex ?? 1;
      if (b.status === "pending" && sub?.completed && (b.type === "tool.call" || b.type === "tool.result")) b.status = "missing";
      list.push(b);
    }
    children[id] = list;
    const summary: SubLedgerSummary = { subExecutionId: id, agent, model, blocks: list.length, chars: list.reduce((s, b) => s + b.chars, 0), tokens: total };
    if (sub) summary.status = sub.status;
    if (sub?.startId) summary.parentBlockId = sub.startId;
    subLedgers.push(summary);
  }

  return {
    window,
    blocks,
    turns,
    credits: st.credits ? { ...st.credits } : null,
    markers: st.markers.map((m) => ({ ...m })),
    usage: st.usage.map((u) => ({ ...u, groups: { ...u.groups } })),
    activity: st.activity.map((a) => ({ ...a })),
    subLedgers,
    children,
    consumers: consumerTotals(blocks, { sizeTokens: S }),
    startup: st.startup ? { ...st.startup, blocks: st.startup.blocks.map((b) => ({ ...b, meta: { ...b.meta } })) } : null,
    diagnostics: {
      lines: st.diag.lines,
      malformedLines: st.diag.malformedLines,
      unknownTypes: { ...st.diag.unknownTypes },
      missingFields: { ...st.diag.missingFields },
      eventTypes: { ...st.diag.eventTypes },
    },
  };
}
