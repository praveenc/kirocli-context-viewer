// Components: the parts of the window that have a content of their own (steering files, skills,
// system instructions, hooks, MCP servers and the category totals of Kiro CLI). A component is
// looked up by its id in the list made from the ledger; no part of a request becomes a path.
import { componentKey, isCallBlock } from "../core/ledger/consumers.js";
import type { LedgerView } from "../core/ledger/ledger.js";
import { weakestProvenance } from "../core/provenance.js";
import type { SessionEntry } from "../core/store/discovery.js";
import type { FsPort } from "../core/store/fsport.js";
import type { Block, ComponentDetail, ComponentLoad, ComponentSummary, HookRun, ServerTool } from "../core/types.js";
import { readContent, readRaw } from "./content.js";

const WITH_CONTENT = new Set(["system", "steering", "skill"]);

function turnOf(v: LedgerView, b: Block): number {
  if (b.request === 0) return 0;
  return b.turnIndex ?? v.usage[(b.request ?? 1) - 1]?.turnIndex ?? v.turns.at(-1)?.index ?? 0;
}

function summarize(v: LedgerView, id: string, kind: ComponentSummary["kind"], name: string, blocks: Block[]): ComponentSummary {
  const inWindow = blocks.filter((b) => b.inWindow);
  // The call that loaded a skill is part of its cost, not a load of its own.
  const loads = blocks
    .filter((b) => kind !== "skill" || !isCallBlock(b))
    .map((b): ComponentLoad => ({ turnIndex: turnOf(v, b), request: b.request ?? 0, blockId: b.id, tokens: b.tokens, inWindow: b.inWindow }));
  const c: ComponentSummary = {
    id,
    kind,
    name,
    tokens: inWindow.reduce((s, b) => s + b.tokens, 0),
    chars: inWindow.reduce((s, b) => s + b.chars, 0),
    provenance: weakestProvenance(inWindow.map((b) => b.provenance.tokens)),
    blockIds: blocks.map((b) => b.id),
    loads,
  };
  if (WITH_CONTENT.has(kind)) {
    const last = blocks.findLast((b) => b.ref && (kind !== "skill" || !isCallBlock(b)));
    if (last) c.contentBlockId = last.id;
  }
  return c;
}

/** The part of a tool id before "::", or undefined for a built-in tool. */
function serverOf(toolId: string): string | undefined {
  const s = toolId.slice(0, toolId.indexOf("::"));
  return s && s !== "tool" ? s : undefined;
}

export function listComponents(v: LedgerView): ComponentSummary[] {
  const found = new Map<string, { kind: ComponentSummary["kind"]; name: string; blocks: Block[] }>();
  const add = (id: string, kind: ComponentSummary["kind"], name: string, b: Block): void => {
    const c = found.get(id);
    if (c) c.blocks.push(b);
    else found.set(id, { kind, name, blocks: [b] });
  };
  for (const b of v.blocks) {
    const k = componentKey(b);
    if (k) add(k.id, k.kind as ComponentSummary["kind"], k.name, b);
    if (b.call?.server) add(`server:${b.call.server}`, "server", b.call.server, b);
    // Loading a tool's spec makes its server known, even when no call follows.
    for (const s of new Set((b.call?.loads ?? []).map(serverOf))) if (s) add(`server:${s}`, "server", s, b);
  }
  return [...found].map(([id, c]) => summarize(v, id, c.kind, c.blocks.length > 1 && c.kind === "unattributed" ? "Unattributed" : c.name, c.blocks));
}

/** Sizes of the specs in the result of a tool-loading call, by tool name. Null when it names no tools. */
function specSizes(text: string): Map<string, number> | null {
  let list: unknown;
  try {
    list = JSON.parse(text);
  } catch {
    try {
      list = text.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as unknown);
    } catch {
      return null;
    }
  }
  const out = new Map<string, number>();
  for (const x of Array.isArray(list) ? list : [list]) {
    const name = typeof x === "object" && x !== null ? (x as { name?: unknown }).name : undefined;
    if (typeof name === "string") out.set(name, JSON.stringify(x).length);
  }
  return out.size ? out : null;
}

function serverDetail(entry: SessionEntry, v: LedgerView, server: string, blocks: Block[], fs: FsPort): ComponentDetail["server"] {
  const tools = new Map<string, ServerTool>();
  const tool = (name: string): ServerTool => {
    let t = tools.get(name);
    if (!t) {
      t = { name, calls: 0, specTokens: null };
      tools.set(name, t);
    }
    return t;
  };
  const prefix = `${server}::`;
  const short = (id: string): string => (id.startsWith(prefix) ? id.slice(prefix.length) : id);
  let calls = 0;
  let callTokens = 0;
  let specTokens: number | null = null;
  for (const b of blocks) {
    if (b.call?.server === server) {
      if (isCallBlock(b)) {
        calls += 1;
        tool(short(b.call.tool)).calls += 1;
      }
      callTokens += b.tokens;
      continue;
    }
    const mine = (b.call?.loads ?? []).filter((t) => t.startsWith(prefix)).map(short);
    for (const t of mine) tool(t);
    if (isCallBlock(b) || b.status !== "ok" || !b.inWindow) continue;
    let sizes: Map<string, number> | null = null;
    if ((b.call?.loads?.length ?? 0) === 1) sizes = new Map([[mine[0]!, b.chars]]);
    else if (b.ref) {
      const got = readRaw(entry, { ...b, ref: b.ref }, fs);
      if (got.ok) sizes = specSizes(typeof got.raw.value === "string" ? got.raw.value : JSON.stringify(got.raw.value));
    }
    for (const [name, chars] of sizes ?? []) {
      if (!mine.includes(short(name))) continue;
      const tokens = b.chars > 0 ? (chars / b.chars) * b.tokens : 0;
      const t = tool(short(name));
      t.specTokens = (t.specTokens ?? 0) + tokens;
      specTokens = (specTokens ?? 0) + tokens;
    }
  }
  return {
    tools: [...tools.values()].sort((a, b) => b.calls - a.calls || (b.specTokens ?? 0) - (a.specTokens ?? 0) || (a.name < b.name ? -1 : 1)),
    calls,
    callTokens,
    specTokens,
    allServersSpecTokens: v.blocks.find((b) => b.id === "mcpTools:mcp")?.tokens ?? 0,
  };
}

function hookRuns(v: LedgerView, blocks: Block[]): HookRun[] {
  const byId = new Map(v.blocks.map((b) => [b.id, b]));
  return blocks.map((b) => {
    const run: HookRun = { blockId: b.id, turnIndex: turnOf(v, b), request: b.request ?? 0 };
    if (typeof b.meta.hookStatus === "string") run.status = b.meta.hookStatus;
    if (typeof b.meta.trigger === "string") run.trigger = b.meta.trigger;
    const call = typeof b.meta.causedBy === "string" ? byId.get(b.meta.causedBy) : undefined;
    if (call) {
      run.callId = call.id;
      run.callTitle = call.title;
    }
    return run;
  });
}

/** One component with its content once, every load, and what its kind adds. Null when it is unknown. */
export function readComponent(entry: SessionEntry, v: LedgerView, id: string, opts: { reveal: boolean; fs: FsPort; sessionId: string }): ComponentDetail | null {
  const c = listComponents(v).find((x) => x.id === id);
  if (!c) return null;
  const ids = new Set(c.blockIds);
  const blocks = v.blocks.filter((b) => ids.has(b.id));
  const out: ComponentDetail = { ...c };
  const source = blocks.find((b) => b.id === c.contentBlockId) ?? (c.kind === "server" || c.kind === "hook" || c.kind === "unattributed" ? undefined : blocks.at(-1));
  if (source) {
    const r = readContent(entry, source, opts);
    if (r.ok) out.content = r.body;
  }
  if (c.kind === "server") out.server = serverDetail(entry, v, c.name, blocks, opts.fs)!;
  if (c.kind === "hook") {
    out.hook = { runs: hookRuns(v, blocks) };
    const type = blocks.at(-1)?.meta.actionType;
    if (typeof type === "string") out.hook.actionType = type;
  }
  if (c.kind === "unattributed") {
    out.unattributed = {
      split: v.window.hasBreakdown,
      parts: v.window.categories.flatMap((cat) => {
        const left = blocks.find((b) => b.id === `unattributed:${cat.id}` && b.inWindow)?.tokens;
        return left === undefined ? [] : [{ category: cat.id, reported: cat.tokens, found: cat.tokens - left, left }];
      }),
    };
  }
  return out;
}
