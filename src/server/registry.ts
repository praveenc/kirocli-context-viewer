// One follower per watched session: tailers for the main trace and each child file, one ledger,
// and the stream clients. The first load reads the file in chunks and reports progress.
import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { join } from "node:path";
import { createLedger, view, type LedgerState, type LedgerView } from "../core/ledger/ledger.js";
import { applyLines } from "../core/ledger/load.js";
import { HeaderCache } from "../core/ledger/headers.js";
import { SUB_ID_RE } from "../core/store/ids.js";
import type { CompiledManifest } from "../core/manifest/index.js";
import { findSession, listSubExecutions, readSessionMeta, refreshSession, type SessionEntry } from "../core/store/discovery.js";
import type { FsPort } from "../core/store/fsport.js";
import { LineFramer } from "../core/tail/framer.js";
import { DirWatcher, Tailer } from "../core/tail/tailer.js";
import type { Block, BlockPart, HeaderMeta, SessionHeader } from "../core/types.js";
import { diff, metaOf, remember, snapshotOf, type Sent } from "./delta.js";
import { SECURITY_HEADERS } from "./guards.js";
import { addParts } from "./parts.js";

const HEARTBEAT_MS = 500;
const RING = 512;
const GRACE_MS = 10_000;
const LOAD_CHUNK = 4 * 1024 * 1024;

/** A load can fail on a read error. The requests that wait for it answer 500; nothing else must see it. */
const ignore = (): void => undefined;

interface Client {
  res: ServerResponse;
  sub?: string;
  sentChild?: Map<string, string>;
}

function write(res: ServerResponse, event: string, data: unknown, id?: string): void {
  res.write(`${id !== undefined ? `id: ${id}\n` : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function openStream(res: ServerResponse): void {
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    "Content-Type": "text/event-stream; charset=utf-8",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 1000\n\n");
}

class Follower extends EventEmitter {
  st!: LedgerState;
  private sent!: Sent;
  private last!: LedgerView;
  private parts = new Map<string, BlockPart[]>();
  seq = 0;
  /**
   * Changes on every rebuild and every server start. Event ids are "<incarnation>.<seq>", so a
   * client can only resume against the same ledger it last saw; any other id gets a snapshot.
   */
  private incarnation = "";
  private ring: { seq: number; delta: unknown }[] = [];
  private readonly clients = new Set<Client>();
  private main: Tailer | undefined;
  private children = new Map<string, Tailer>();
  private dir: DirWatcher | undefined;
  private heartbeat: NodeJS.Timeout | undefined;
  private flushTimer: NodeJS.Immediate | undefined;
  private graceTimer: NodeJS.Timeout | undefined;
  /** Changes on each rebuild. A load of an older generation stops and writes nothing more. */
  private gen = 0;
  private loading: Promise<void> | undefined;
  loaded = false;
  private stopped = false;

  constructor(
    public entry: SessionEntry,
    private manifest: CompiledManifest,
    private readonly fs: FsPort,
    private readonly headerCache: HeaderCache,
    private readonly opts: { pollMs?: number; graceMs?: number; loadChunkBytes?: number; home: string },
  ) {
    super();
    this.fresh();
  }

  private fresh(): void {
    this.st = createLedger({ manifest: this.manifest, session: readSessionMeta(this.entry.dir, this.fs) });
    this.last = view(this.st);
    this.parts = new Map();
    this.sent = remember(this.last, this.meta());
    this.incarnation = randomBytes(6).toString("hex");
  }

  private meta(): HeaderMeta {
    return metaOf(this.headerCache.header(this.entry));
  }

  private eid(seq = this.seq): string {
    return `${this.incarnation}.${seq}`;
  }

  /** Load the files and start watching. Resolves when the first load is complete. */
  start(): Promise<void> {
    this.loading ??= this.load();
    return this.loading;
  }

  private async load(): Promise<void> {
    this.heartbeat ??= setInterval(() => this.beat(), HEARTBEAT_MS);
    const gen = this.gen;
    for (const id of listSubExecutions(this.entry.dir, this.fs)) this.addChild(id);
    const { offset, line, ino } = await this.loadMain(gen);
    if (this.stopped) return;
    if (gen !== this.gen) return this.start(); // a rebuild started a new load (#36): wait for that one
    const tailOpts: ConstructorParameters<typeof Tailer>[1] = { startOffset: offset, startLine: line };
    if (ino !== undefined) tailOpts.ino = ino;
    if (this.opts.pollMs !== undefined) tailOpts.pollMs = this.opts.pollMs;
    const main = new Tailer(this.entry.messagesPath, tailOpts);
    this.main = main;
    main.on("lines", (ls) => {
      if (this.main !== main) return; // a tailer replaced by a rebuild
      applyLines(this.st, ls);
      this.schedule();
    });
    this.main.on("reset", () => void this.rebuild().catch(ignore));
    this.main.on("error", () => undefined);
    this.main.start();
    const dirOpts: { pollMs?: number } = {};
    if (this.opts.pollMs !== undefined) dirOpts.pollMs = this.opts.pollMs;
    this.dir = new DirWatcher(join(this.entry.dir, "sub-executions"), (n) => n.endsWith(".jsonl") && SUB_ID_RE.test(n.slice(0, -6)), dirOpts);
    this.dir.on("added", (name: string) => this.addChild(name.slice(0, -6)));
    this.dir.on("changed", (names?: ReadonlySet<string>) => {
      // A replaced file starts a rebuild inside this loop, so read only the tailers that are still current.
      for (const [id, t] of [...this.children]) if ((!names || names.has(`${id}.jsonl`)) && this.children.get(id) === t) this.readChild(t);
    });
    this.dir.on("error", () => undefined);
    this.dir.start();
    this.loaded = true;
    this.flush(true);
    this.broadcastSnapshot();
  }

  /** Read the main trace in chunks, yielding between chunks so progress reaches the clients. */
  private async loadMain(gen: number): Promise<{ offset: number; line: number; ino?: number }> {
    const ledger = this.st;
    let fd: number;
    try {
      fd = openSync(this.entry.messagesPath, "r");
    } catch {
      return { offset: 0, line: 0 };
    }
    const framer = new LineFramer();
    try {
      const st = fstatSync(fd);
      const total = st.size;
      const buf = Buffer.allocUnsafe(Math.min(this.opts.loadChunkBytes ?? LOAD_CHUNK, Math.max(1, total)));
      let at = 0;
      while (at < total && !this.stopped && gen === this.gen) {
        const n = readSync(fd, buf, 0, Math.min(buf.length, total - at), at);
        if (n <= 0) break;
        at += n;
        applyLines(ledger, framer.push(buf.subarray(0, n)));
        this.progress(at, total);
        await new Promise((r) => setImmediate(r));
      }
      return { offset: framer.offset, line: framer.line, ino: st.ino };
    } finally {
      closeSync(fd);
    }
  }

  /** Read one sub-agent file. The folder watcher calls this, so the tailer needs no watcher of its own. */
  private readChild(t: Tailer): void {
    try {
      t.readNow();
    } catch {
      /* an unreadable file: the poll tries it again */
    }
  }

  private addChild(id: string): void {
    if (this.children.has(id) || !SUB_ID_RE.test(id)) return;
    const t = new Tailer(join(this.entry.dir, "sub-executions", `${id}.jsonl`));
    t.on("lines", (ls) => {
      if (this.children.get(id) !== t) return; // a tailer replaced by a rebuild
      applyLines(this.st, ls, id);
      this.schedule();
    });
    t.on("reset", () => void this.rebuild().catch(ignore));
    this.children.set(id, t);
    this.readChild(t);
  }

  /** A file shrank or was replaced: drop everything and read again from byte 0. */
  private async rebuild(): Promise<void> {
    this.gen += 1;
    this.stopWatchers();
    this.fresh();
    this.loading = undefined;
    this.loaded = false;
    await this.start();
  }

  private schedule(): void {
    if (this.flushTimer || !this.loaded) return;
    this.flushTimer = setImmediate(() => {
      this.flushTimer = undefined;
      this.flush(false);
    });
  }

  /** Compute the view, send a delta when it changed. `silent` records the state without sending. */
  private flush(silent: boolean): void {
    const v = view(this.st);
    addParts(v.blocks, this.entry, this.fs, this.parts);
    const meta = this.meta();
    const d = silent ? null : diff(this.sent, v, meta, this.seq + 1);
    this.last = v;
    if (silent) {
      this.seq += 1;
      this.sent = remember(v, meta);
      this.ring = [];
      return;
    }
    if (d) {
      this.seq = d.seq;
      this.sent = remember(v, meta);
      this.ring.push({ seq: d.seq, delta: d });
      if (this.ring.length > RING) this.ring.shift();
      for (const c of this.clients) {
        if (c.sub) this.sendChild(c, false);
        else write(c.res, "delta", d, this.eid(d.seq));
      }
    }
    this.emit("flush", this.seq);
  }

  header(cache: HeaderCache): SessionHeader {
    const h = cache.header(this.entry);
    if (this.loaded) {
      h.contextPct = this.last.window.usageKnown ? this.last.window.usagePercentage : null;
      h.credits = this.last.credits;
    }
    return h;
  }

  currentView(): LedgerView {
    return this.last;
  }

  private snapshot() {
    return snapshotOf(this.header(this.headerCache), this.last, this.manifest.version, this.seq);
  }

  private broadcastSnapshot(): void {
    for (const c of this.clients) {
      if (c.sub) this.sendChild(c, true);
      else write(c.res, "snapshot", this.snapshot(), this.eid());
    }
  }

  private progress(loaded: number, total: number): void {
    for (const c of this.clients) write(c.res, "progress", { loadedBytes: loaded, totalBytes: total });
  }

  private beats = 0;

  private beat(): void {
    const t = Date.now();
    if (++this.beats % 10 === 0) {
      const e = refreshSession(this.opts.home, this.entry, { fs: this.fs });
      if (e) this.entry = e;
      if (JSON.stringify(this.meta()) !== this.sent.session) this.schedule();
    }
    for (const c of this.clients) write(c.res, "heartbeat", { t, seq: this.seq, live: this.entry.live, loading: !this.loaded });
  }

  private sendChild(c: Client, full: boolean): void {
    const id = c.sub!;
    const blocks: Block[] = this.last.children[id] ?? [];
    const summary = this.last.subLedgers.find((s) => s.subExecutionId === id) ?? null;
    if (full || !c.sentChild) {
      c.sentChild = new Map(blocks.map((b) => [b.id, JSON.stringify(b)]));
      write(c.res, "snapshot", { subExecutionId: id, summary, blocks, seq: this.seq, manifestVersion: this.manifest.version }, this.eid());
      return;
    }
    const added: Block[] = [];
    const updated: Block[] = [];
    const seen = new Set<string>();
    for (const b of blocks) {
      seen.add(b.id);
      const k = JSON.stringify(b);
      const prev = c.sentChild.get(b.id);
      if (prev === undefined) added.push(b);
      else if (prev !== k) updated.push(b);
      c.sentChild.set(b.id, k);
    }
    const removed = [...c.sentChild.keys()].filter((k) => !seen.has(k));
    for (const k of removed) c.sentChild.delete(k);
    if (added.length || updated.length || removed.length) write(c.res, "delta", { seq: this.seq, added, updated, evicted: [], removed, summary }, this.eid());
  }

  /** Attach a stream client. `lastEventId` resumes from a delta still in the ring. */
  attach(res: ServerResponse, opts: { lastEventId?: string; sub?: string } = {}): void {
    if (this.graceTimer) {
      clearTimeout(this.graceTimer);
      this.graceTimer = undefined;
    }
    const c: Client = { res };
    if (opts.sub) c.sub = opts.sub;
    this.clients.add(c);
    res.on("close", () => this.detach(c));
    if (!this.loaded) {
      write(res, "progress", { loadedBytes: 0, totalBytes: this.entry.size });
      return; // the snapshot follows when the load completes
    }
    if (c.sub) {
      this.sendChild(c, true);
      return;
    }
    const m = /^([0-9a-f]{12})\.(\d{1,12})$/.exec(opts.lastEventId ?? "");
    const from = m && m[1] === this.incarnation ? Number(m[2]) : undefined;
    if (from !== undefined && from <= this.seq && this.ring.length && from >= this.ring[0]!.seq - 1) {
      for (const r of this.ring) if (r.seq > from) write(res, "delta", r.delta, this.eid(r.seq));
      return;
    }
    write(res, "snapshot", this.snapshot(), this.eid());
  }

  private detach(c: Client): void {
    this.clients.delete(c);
    if (!this.graceTimer) this.idleSoon();
  }

  /** With no stream client, emit `idle` after the grace period. A new request starts the period again. */
  idleSoon(): void {
    if (this.clients.size > 0) return;
    if (this.graceTimer) clearTimeout(this.graceTimer);
    this.graceTimer = setTimeout(() => this.emit("idle"), this.opts.graceMs ?? GRACE_MS);
    this.graceTimer.unref();
  }

  get clientCount(): number {
    return this.clients.size;
  }

  private stopWatchers(): void {
    this.main?.stop();
    this.main = undefined;
    for (const t of this.children.values()) t.stop();
    this.children.clear();
    this.dir?.stop();
    this.dir = undefined;
    if (this.flushTimer) clearImmediate(this.flushTimer);
    this.flushTimer = undefined;
  }

  stop(): void {
    this.stopped = true;
    this.stopWatchers();
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.graceTimer) clearTimeout(this.graceTimer);
    for (const c of this.clients) c.res.end();
    this.clients.clear();
  }

  /** Swap the manifest and rebuild from the files. */
  async setManifest(m: CompiledManifest): Promise<void> {
    this.manifest = m;
    await this.rebuild();
  }

  /** Stop writing to clients: used before a server shuts down. */
  endClients(): void {
    for (const c of this.clients) c.res.end();
  }
}

export class Registry {
  private readonly followers = new Map<string, Follower>();
  readonly headers: HeaderCache;

  constructor(
    readonly home: string,
    private manifest: CompiledManifest,
    private readonly fs: FsPort,
    private readonly opts: { pollMs?: number; graceMs?: number; loadChunkBytes?: number } = {},
  ) {
    this.headers = new HeaderCache(fs);
  }

  /** The follower of a session id that is in the store listing, or null. */
  follow(id: string): Follower | null {
    const existing = this.followers.get(id);
    if (existing) {
      existing.idleSoon();
      return existing;
    }
    const entry = findSession(this.home, id, { fs: this.fs });
    if (!entry) return null;
    const f = new Follower(entry, this.manifest, this.fs, this.headers, { ...this.opts, home: this.home });
    f.on("idle", () => {
      if (f.clientCount === 0) {
        f.stop();
        this.followers.delete(id);
      }
    });
    this.followers.set(id, f);
    f.start().catch(ignore);
    // A route other than the stream attaches no client, so the follower must still close (#35).
    f.idleSoon();
    return f;
  }

  get(id: string): Follower | undefined {
    return this.followers.get(id);
  }

  setManifest(m: CompiledManifest): void {
    this.manifest = m;
    for (const f of this.followers.values()) f.setManifest(m).catch(ignore);
  }

  currentManifest(): CompiledManifest {
    return this.manifest;
  }

  stop(): void {
    for (const f of this.followers.values()) f.stop();
    this.followers.clear();
  }
}
