// Tails an append-only file by byte offset. Read-only: the watched file is only ever opened "r".
import { EventEmitter } from "node:events";
import { closeSync, fstatSync, openSync, readSync, readdirSync, watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import { basename, dirname } from "node:path";
import { LineFramer } from "./framer.js";
import type { FramedLine } from "./framer.js";

interface TailerOptions {
  pollMs?: number;
  chunkBytes?: number;
  /** Resume after content that was already read: the byte offset and line index of the next line. */
  startOffset?: number;
  startLine?: number;
  /** The inode of the file that was already read, so a replacement before start() is detected. */
  ino?: number;
}

type ResetReason = "truncated" | "replaced";

const COALESCE_MS = 10;

function toError(e: unknown): Error {
  return e instanceof Error ? e : new Error(String(e));
}

/** Emit "error" only when someone listens; an unhandled "error" event would throw. */
function emitError(em: EventEmitter, e: unknown): void {
  if (em.listenerCount("error") > 0) {
    try {
      em.emit("error", toError(e));
    } catch {
      /* a listener threw; never propagate out of a watcher callback */
    }
  }
}

/** Shared fs.watch (parent directory) plus stat poll plumbing, with burst coalescing. */
abstract class Watched extends EventEmitter {
  protected readonly pollMs: number;
  private watcher: FSWatcher | undefined;
  private pollTimer: NodeJS.Timeout | undefined;
  private burstTimer: NodeJS.Timeout | undefined;
  private running = false;
  /** Names seen in the current burst. Undefined when an event had no name: then everything may have changed. */
  private changed: Set<string> | undefined = new Set();

  constructor(
    protected readonly watchDir: string,
    pollMs: number,
    private readonly nameFilter: ((name: string) => boolean) | undefined,
  ) {
    super();
    this.pollMs = pollMs;
  }

  /** `changed`: the names that an event reported. Undefined on a poll. */
  protected abstract tick(changed?: ReadonlySet<string>): void;

  start(): void {
    if (this.running) return;
    this.running = true;
    this.safeTick();
    this.attach();
    this.pollTimer = setInterval(() => {
      if (!this.watcher) this.attach();
      this.safeTick();
    }, this.pollMs);
  }

  stop(): void {
    this.running = false;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.burstTimer) clearTimeout(this.burstTimer);
    this.pollTimer = undefined;
    this.burstTimer = undefined;
    this.closeWatcher();
  }

  private closeWatcher(): void {
    try {
      this.watcher?.close();
    } catch {
      /* ignore */
    }
    this.watcher = undefined;
  }

  private attach(): void {
    try {
      const w = watch(this.watchDir, { persistent: true }, (_ev, name) => {
        if (!this.running) return;
        const n = name === null || name === undefined ? undefined : String(name);
        if (n !== undefined && this.nameFilter && !this.nameFilter(n)) return;
        if (n === undefined) this.changed = undefined;
        else this.changed?.add(n);
        this.schedule();
      });
      w.on("error", () => {
        // directory removed or unwatchable: drop the watcher, the poll re-attaches
        if (this.watcher === w) this.closeWatcher();
      });
      this.watcher = w;
    } catch {
      this.watcher = undefined; // missing directory is fine; retried on the next poll
    }
  }

  private schedule(): void {
    if (this.burstTimer) return;
    this.burstTimer = setTimeout(() => {
      this.burstTimer = undefined;
      const changed = this.changed;
      this.changed = new Set();
      if (this.running) this.safeTick(changed);
    }, COALESCE_MS);
  }

  private safeTick(changed?: ReadonlySet<string>): void {
    try {
      this.tick(changed);
    } catch (e) {
      emitError(this, e);
    }
  }
}

export class Tailer extends Watched {
  private framer: LineFramer;
  /** Set by stop(). A stopped tailer emits nothing, even from inside a read it is running. */
  private closed = false;
  private readonly chunkBytes: number;
  private ino: number | undefined;
  private reading = false;

  constructor(
    private readonly path: string,
    opts: TailerOptions = {},
  ) {
    const base = basename(path);
    super(dirname(path), opts.pollMs ?? 250, (n) => n === base);
    this.chunkBytes = opts.chunkBytes ?? 1024 * 1024;
    this.framer = new LineFramer(opts.startOffset ?? 0, opts.startLine ?? 0);
    if (opts.ino !== undefined) this.ino = opts.ino;
  }

  protected override tick(): void {
    this.readNow();
  }

  override stop(): void {
    this.closed = true;
    super.stop();
  }

  /** Synchronous read to EOF. Emits `lines`, and `reset` first when the file shrank or was replaced. */
  readNow(): void {
    if (this.reading) return;
    this.reading = true;
    try {
      this.readInner();
    } finally {
      this.reading = false;
    }
  }

  private readInner(): void {
    let fd: number;
    try {
      fd = openSync(this.path, "r");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return; // wait for the file
      throw e;
    }
    try {
      const st = fstatSync(fd);
      const pos = this.framer.offset + this.framer.pending;
      if (this.ino !== undefined && st.ino !== this.ino) {
        this.doReset("replaced");
      } else if (st.size < pos) {
        this.doReset("truncated");
      }
      // A reset listener may stop this tailer and start another one; then this read must end.
      if (this.closed) return;
      this.ino = st.ino;
      let at = this.framer.offset + this.framer.pending;
      if (st.size <= at) return; // nothing new, the usual case for a poll
      const buf = Buffer.allocUnsafe(this.chunkBytes);
      for (;;) {
        const n = readSync(fd, buf, 0, buf.length, at);
        if (n <= 0) break;
        at += n;
        const lines: FramedLine[] = this.framer.push(buf.subarray(0, n));
        if (this.closed) return;
        if (lines.length > 0) this.emit("lines", lines);
      }
    } finally {
      closeSync(fd);
    }
  }

  private doReset(reason: ResetReason): void {
    this.framer = new LineFramer();
    this.emit("reset", { reason });
  }
}

type NameFilter = (name: string) => boolean;

/**
 * Emits `added(name)` once per file in a directory that matches the filter. Existing files count on
 * first scan. Then emits `changed(names)`: the files that may have new content, or undefined for all.
 */
export class DirWatcher extends Watched {
  private readonly seen = new Set<string>();
  private readonly filter: NameFilter;

  constructor(
    private readonly dir: string,
    filter: NameFilter = () => true,
    opts: { pollMs?: number } = {},
  ) {
    super(dir, opts.pollMs ?? 250, undefined);
    this.filter = filter;
  }

  protected override tick(changed?: ReadonlySet<string>): void {
    this.scanNow();
    this.emit("changed", changed);
  }

  scanNow(): void {
    let names: string[];
    try {
      names = readdirSync(this.dir);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR") return;
      throw e;
    }
    for (const name of names.sort()) {
      if (this.seen.has(name) || !this.filter(name)) continue;
      this.seen.add(name);
      this.emit("added", name);
    }
  }
}
