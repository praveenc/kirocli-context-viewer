// Reloads the user manifest when its file changes, without a restart (spec section 6.3).
import { EventEmitter } from "node:events";
import { nodeFs, type FsPort } from "../store/fsport.js";
import { loadManifest, type CompiledManifest } from "./index.js";

export class ManifestWatcher extends EventEmitter {
  private timer: NodeJS.Timeout | undefined;
  private stamp = "";
  current: CompiledManifest;

  constructor(
    readonly path: string | undefined,
    private readonly opts: { pollMs?: number; fs?: FsPort } = {},
  ) {
    super();
    this.current = loadManifest(path, opts.fs ?? nodeFs);
    this.stamp = this.read();
  }

  private read(): string {
    if (!this.path) return "";
    const st = (this.opts.fs ?? nodeFs).stat(this.path);
    return st ? `${st.size}:${st.mtimeMs}` : "absent";
  }

  /** Check the file now. Emits `change` with the new compiled manifest when its version changed. */
  check(): void {
    const s = this.read();
    if (s === this.stamp) return;
    this.stamp = s;
    const next = loadManifest(this.path, this.opts.fs ?? nodeFs);
    if (next.version === this.current.version && next.userError === this.current.userError) return;
    this.current = next;
    this.emit("change", next);
  }

  start(): this {
    if (!this.timer && this.path) {
      this.timer = setInterval(() => this.check(), this.opts.pollMs ?? 1000);
      this.timer.unref();
    }
    return this;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
}
