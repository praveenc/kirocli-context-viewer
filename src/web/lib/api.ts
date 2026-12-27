// HTTP and stream access. Same origin only; content is inserted as text by React, never as HTML.
import { componentKey } from "../../core/ledger/consumers.js";
import { SESSION_ID_RE } from "../../core/store/ids.js";
import type { Block, BlockContent, BlockTypeDef, ComponentDetail, ConsumerMode, Manifest, Preview, SessionHeader, SubLedgerSummary } from "../../core/types.js";
import { clearQueue, enqueue, getState, setState, type RowRef, type StreamEvent } from "./store.js";

const STALE_MS = 2000;

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { credentials: "same-origin", cache: "no-store", ...init });
  const body = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body;
}

export async function loadSessions(): Promise<void> {
  try {
    const r = await json<{ sessions: SessionHeader[] }>("/api/sessions");
    setState({ sessions: r.sessions, sessionsError: undefined });
  } catch (e) {
    setState({ sessionsError: (e as Error).message });
  }
}

export async function loadManifest(): Promise<void> {
  try {
    const r = await json<{ version: string; manifest: Manifest; userError?: string; viewerVersion?: string; checkedKiroCli?: string }>("/api/manifest");
    const types = new Map<string, BlockTypeDef>(r.manifest.types.map((t) => [t.id, t]));
    setState({ manifest: r.manifest, types, manifestError: r.userError, viewerVersion: r.viewerVersion, checkedKiroCli: r.checkedKiroCli });
  } catch (e) {
    setState({ manifestError: (e as Error).message });
  }
}

function blockUrl(sessionId: string, blockId: string): string {
  return `/api/sessions/${encodeURIComponent(sessionId)}/blocks/${encodeURIComponent(blockId)}`;
}

/** `look` asks for the first look at a long text instead of all of it. */
export interface ReadOptions {
  reveal: boolean;
  look?: boolean;
}

function read<T>(url: string, o: ReadOptions): Promise<T> {
  const q = [o.reveal ? "reveal=1" : "", o.look ? "lines=start" : ""].filter(Boolean).join("&");
  return json<T>(q ? `${url}?${q}` : url, o.reveal ? { headers: { "X-KCV-Reveal": "1" } } : undefined);
}

export function fetchContent(sessionId: string, blockId: string, o: ReadOptions): Promise<BlockContent> {
  return read<BlockContent>(blockUrl(sessionId, blockId), o);
}

export function fetchSpill(url: string, o: ReadOptions): Promise<BlockContent> {
  return read<BlockContent>(url, o);
}

export function fetchComponent(sessionId: string, componentId: string, o: ReadOptions): Promise<ComponentDetail> {
  return read<ComponentDetail>(`/api/sessions/${encodeURIComponent(sessionId)}/components/${encodeURIComponent(componentId)}`, o);
}

// ---------- the session stream ----------

let source: EventSource | undefined;
let staleTimer: number | undefined;

function listen(es: EventSource, kind: StreamEvent["kind"]): void {
  es.addEventListener(kind, (ev) => {
    try {
      enqueue({ kind, data: JSON.parse((ev as MessageEvent<string>).data) } as StreamEvent);
      // The server sends a new snapshot after a manifest change, so get the manifest again.
      // A snapshot is rare (connect, reconnect, rebuild), and this also picks up a new manifest error.
      if (kind === "snapshot") void loadManifest();
    } catch {
      /* a broken event is dropped; the next snapshot repairs the state */
    }
  });
}

/** Follow one session. EventSource reconnects by itself and resumes with Last-Event-ID. */
export function follow(id: string): void {
  unfollow();
  closeSub();
  setState({ currentId: id, data: undefined, stream: "connecting", lastEventAt: performance.now(), selectedId: undefined, selectedRow: undefined, sel: undefined, drawer: undefined, subId: undefined, progress: undefined });
  const es = new EventSource(`/api/sessions/${encodeURIComponent(id)}/stream`);
  source = es;
  for (const k of ["snapshot", "delta", "progress", "heartbeat"] as const) listen(es, k);
  // A lost connection reopens by itself. The browser closes the stream only when the server refuses it.
  es.addEventListener("error", () => {
    if (source !== es || es.readyState !== EventSource.CLOSED) return;
    unfollow();
    setState({ stream: "missing" });
  });
  staleTimer = window.setInterval(() => {
    const s = getState();
    if (s.stream !== "stale" && s.stream !== "idle" && performance.now() - s.lastEventAt > STALE_MS) setState({ stream: "stale" });
  }, 100);
}

/** Close the open session and show the session list (the home page). */
export function goHome(): void {
  unfollow();
  closeSub();
  setState({ currentId: undefined, data: undefined, stream: "idle", selectedId: undefined, selectedRow: undefined, sel: undefined, drawer: undefined, progress: undefined, pickerOpen: false });
  if (location.hash && location.hash !== "#/") location.hash = "/";
}

function unfollow(): void {
  source?.close();
  source = undefined;
  clearQueue();
  if (staleTimer) window.clearInterval(staleTimer);
  staleTimer = undefined;
}

// ---------- routing ----------

const ROUTE = new RegExp(`^#/s/(${SESSION_ID_RE.source.slice(1, -1)})(?:/(b|c/(?:item|tool|server|type))/(.+))?$`, SESSION_ID_RE.flags);

/** `#/s/<session>`, then `/b/<block>` for an open block or `/c/<mode>/<id>` for an open row. */
export function readRoute(): { session?: string; block?: string; row?: RowRef } {
  const m = ROUTE.exec(location.hash);
  if (!m) return {};
  const out: ReturnType<typeof readRoute> = { session: m[1]! };
  if (m[2] && m[3]) {
    try {
      const id = decodeURIComponent(m[3]);
      if (m[2] === "b") out.block = id;
      else out.row = { mode: m[2].slice(2) as ConsumerMode, id };
    } catch {
      /* ignore a broken id */
    }
  }
  return out;
}

export function go(session: string, block?: string): void {
  if (block) setState({ drawer: undefined });
  const h = `#/s/${session}${block ? `/b/${encodeURIComponent(block)}` : ""}`;
  if (location.hash !== h) location.hash = h;
}

/** Open one row of the ranked list in the inspector. */
export function goRow(session: string, mode: ConsumerMode, id: string): void {
  setState({ drawer: undefined });
  const h = `#/s/${session}/c/${mode}/${encodeURIComponent(id)}`;
  if (location.hash !== h) location.hash = h;
}

/** Open a block of the main session: a component block opens the component, with every load of it. */
export function openItem(session: string, b: Block): void {
  const c = b.scope === "main" ? componentKey(b) : undefined;
  if (c) goRow(session, "item", c.id);
  else go(session, b.id);
}

// ---------- one sub-agent run (FR-14) ----------

let subSource: EventSource | undefined;

/**
 * Open the stream of one sub-agent run of the current session. Its blocks go to state.sub. With
 * `show` false only the blocks table reads the run, and the view of the run stays closed.
 */
export function openSub(subExecutionId: string, show = true): void {
  closeSub();
  const session = getState().currentId;
  if (!session) return;
  setState({ subId: show ? subExecutionId : undefined, sub: { id: subExecutionId, blocks: [], summary: null } });
  const es = new EventSource(`/api/sessions/${encodeURIComponent(session)}/sub/${encodeURIComponent(subExecutionId)}/stream`);
  subSource = es;
  type SubSnap = { subExecutionId: string; summary: SubLedgerSummary | null; blocks: Block[] };
  type SubDelta = { added: Block[]; updated: Block[]; removed: string[]; summary: SubLedgerSummary | null };
  es.addEventListener("snapshot", (ev) => {
    const d = JSON.parse((ev as MessageEvent<string>).data) as SubSnap;
    setState({ sub: { id: d.subExecutionId, blocks: d.blocks, summary: d.summary } });
  });
  es.addEventListener("delta", (ev) => {
    const d = JSON.parse((ev as MessageEvent<string>).data) as SubDelta;
    const cur = getState().sub;
    if (!cur) return;
    const byId = new Map(cur.blocks.map((b) => [b.id, b]));
    for (const id of d.removed) byId.delete(id);
    for (const b of [...d.updated, ...d.added]) byId.set(b.id, b);
    const order = cur.blocks.filter((b) => byId.has(b.id)).map((b) => byId.get(b.id)!);
    for (const b of d.added) if (!cur.blocks.some((x) => x.id === b.id)) order.push(b);
    setState({ sub: { id: cur.id, blocks: order, summary: d.summary ?? cur.summary } });
  });
}

export function closeSub(): void {
  subSource?.close();
  subSource = undefined;
  setState({ subId: undefined, sub: undefined });
}

/** The always-on split of an earlier session with the same agent and workspace (rule R-6), or null. */
export async function fetchPreview(sessionId: string): Promise<Preview | null> {
  const r = await json<{ preview: Preview | null }>(`/api/sessions/${encodeURIComponent(sessionId)}/preview`);
  return r.preview;
}
