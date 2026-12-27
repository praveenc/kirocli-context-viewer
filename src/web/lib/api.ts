// HTTP and stream access. Same origin only; content is inserted as text by React, never as HTML.
import type { Block, BlockContent, BlockTypeDef, Manifest, SessionHeader, SubLedgerSummary } from "../../core/types.js";
import { clearQueue, enqueue, getState, setState, type StreamEvent } from "./store.js";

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
    setState({ types, manifestError: r.userError, viewerVersion: r.viewerVersion, checkedKiroCli: r.checkedKiroCli });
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
  setState({ currentId: id, data: undefined, stream: "connecting", lastEventAt: performance.now(), sel: undefined, hist: [], focus: undefined, replay: undefined, progress: undefined });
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
  setState({ currentId: undefined, data: undefined, stream: "idle", sel: undefined, hist: [], focus: undefined, replay: undefined, progress: undefined, pickerOpen: false });
  if (location.hash && location.hash !== "#/") location.hash = "/";
}

function unfollow(): void {
  source?.close();
  source = undefined;
  clearQueue();
  if (staleTimer) window.clearInterval(staleTimer);
  staleTimer = undefined;
}

// ---------- one sub-agent run (FR-14) ----------

let subSource: EventSource | undefined;

/** Open the stream of one sub-agent run of the current session. Its blocks go to state.sub. */
export function openSub(subExecutionId: string): void {
  closeSub();
  const session = getState().currentId;
  if (!session) return;
  setState({ sub: { id: subExecutionId, blocks: [], summary: null } });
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
  setState({ sub: undefined });
}
