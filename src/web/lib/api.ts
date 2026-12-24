// HTTP and stream access. Same origin only; content is inserted as text by React, never as HTML.
import type { Block, BlockTypeDef, Manifest, SessionHeader, SubLedgerSummary } from "../../core/types.js";
import { enqueue, getState, setState, type StreamEvent } from "./store.js";

export const STALE_MS = 2000;

export interface BlockContent {
  id: string;
  type: string;
  title: string;
  contentType: "json" | "markdown" | "text";
  content: string;
  redacted: boolean;
  findings: { kind: string; length: number }[];
  revealed: boolean;
  chars: number;
  note?: string;
  spill?: { name: string; url: string };
}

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
    const r = await json<{ version: string; manifest: Manifest; userError?: string }>("/api/manifest");
    const types = new Map<string, BlockTypeDef>(r.manifest.types.map((t) => [t.id, t]));
    setState({ manifest: r.manifest, types, manifestError: r.userError });
  } catch (e) {
    setState({ manifestError: (e as Error).message });
  }
}

export function blockUrl(sessionId: string, blockId: string): string {
  return `/api/sessions/${encodeURIComponent(sessionId)}/blocks/${encodeURIComponent(blockId)}`;
}

export function fetchContent(sessionId: string, blockId: string, reveal: boolean): Promise<BlockContent> {
  const url = blockUrl(sessionId, blockId) + (reveal ? "?reveal=1" : "");
  return json<BlockContent>(url, reveal ? { headers: { "X-KCV-Reveal": "1" } } : undefined);
}

export function fetchSpill(url: string, reveal: boolean): Promise<BlockContent> {
  return json<BlockContent>(url + (reveal ? "?reveal=1" : ""), reveal ? { headers: { "X-KCV-Reveal": "1" } } : undefined);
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
  setState({ currentId: id, data: undefined, stream: "connecting", lastEventAt: performance.now(), selectedId: undefined, subId: undefined, progress: undefined });
  const es = new EventSource(`/api/sessions/${encodeURIComponent(id)}/stream`);
  source = es;
  for (const k of ["snapshot", "delta", "progress", "heartbeat"] as const) listen(es, k);
  staleTimer = window.setInterval(() => {
    const s = getState();
    if (s.stream !== "stale" && s.stream !== "idle" && performance.now() - s.lastEventAt > STALE_MS) setState({ stream: "stale" });
  }, 100);
}

/** Close the open session and show the session list (the home page). */
export function goHome(): void {
  unfollow();
  closeSub();
  setState({ currentId: undefined, data: undefined, stream: "idle", selectedId: undefined, subId: undefined, sub: undefined, progress: undefined, pickerOpen: false });
  if (location.hash && location.hash !== "#/") location.hash = "/";
}

export function unfollow(): void {
  source?.close();
  source = undefined;
  if (staleTimer) window.clearInterval(staleTimer);
  staleTimer = undefined;
}

// ---------- routing ----------

const ROUTE = /^#\/s\/(sess_[0-9a-fA-F-]{36})(?:\/b\/(.+))?$/;

export function readRoute(): { session?: string; block?: string } {
  const m = ROUTE.exec(location.hash);
  if (!m) return {};
  const out: { session?: string; block?: string } = { session: m[1]! };
  if (m[2]) {
    try {
      out.block = decodeURIComponent(m[2]);
    } catch {
      /* ignore a broken block id */
    }
  }
  return out;
}

export function go(session: string, block?: string): void {
  const h = `#/s/${session}${block ? `/b/${encodeURIComponent(block)}` : ""}`;
  if (location.hash !== h) location.hash = h;
}

// ---------- one sub-agent run (FR-14) ----------

let subSource: EventSource | undefined;

/** Open the stream of one sub-agent run of the current session. Its blocks go to state.sub. */
export function openSub(subExecutionId: string): void {
  closeSub();
  const session = getState().currentId;
  if (!session) return;
  setState({ subId: subExecutionId, sub: { id: subExecutionId, blocks: [], summary: null } });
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

export interface Preview {
  sourceSessionId: string;
  sourceTitle: string;
  blocks: Block[];
}

/** The always-on split of an earlier session with the same agent and workspace (rule R-6), or null. */
export async function fetchPreview(sessionId: string): Promise<Preview | null> {
  const r = await json<{ preview: Preview | null }>(`/api/sessions/${encodeURIComponent(sessionId)}/preview`);
  return r.preview;
}
