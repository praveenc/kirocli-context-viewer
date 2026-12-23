// Test helpers: a real server on an ephemeral loopback port, raw requests and an SSE reader.
import { request } from "node:http";
import { createApp, type App } from "../../src/server/app.js";

export interface Started {
  app: App;
  port: number;
  base: string;
}

export async function start(kiroHome: string, extra: Partial<Parameters<typeof createApp>[0]> = {}): Promise<Started> {
  const app = createApp({ kiroHome, manifestPath: "/nonexistent/kcv-test/block-types.json", pollMs: 50, ...extra });
  const { port } = await app.listen(0);
  return { app, port, base: `http://127.0.0.1:${port}` };
}

export interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** A raw GET with full control of the headers, including Host. */
export function get(port: number, path: string, headers: Record<string, string> = {}, method = "GET"): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    req.end();
  });
}

export interface SseEvent {
  event: string;
  id?: string;
  data: unknown;
  at: number;
}

/** A server-sent events reader. `events` fills as they arrive. */
export class SseClient {
  readonly events: SseEvent[] = [];
  private buf = "";
  private waiters: { pred: (e: SseEvent) => boolean; resolve: (e: SseEvent) => void; timer: NodeJS.Timeout }[] = [];
  private req;
  status = 0;

  constructor(port: number, path: string, headers: Record<string, string> = {}) {
    this.req = request({ host: "127.0.0.1", port, path, headers: { host: `127.0.0.1:${port}`, accept: "text/event-stream", ...headers } }, (res) => {
      this.status = res.statusCode ?? 0;
      res.setEncoding("utf8");
      res.on("data", (c: string) => this.feed(c));
    });
    this.req.on("error", () => undefined);
    this.req.end();
  }

  private feed(c: string): void {
    this.buf += c;
    let i: number;
    while ((i = this.buf.indexOf("\n\n")) >= 0) {
      const raw = this.buf.slice(0, i);
      this.buf = this.buf.slice(i + 2);
      const e: SseEvent = { event: "message", data: null, at: performance.now() };
      let data = "";
      for (const l of raw.split("\n")) {
        if (l.startsWith("event: ")) e.event = l.slice(7);
        else if (l.startsWith("id: ")) e.id = l.slice(4);
        else if (l.startsWith("data: ")) data += l.slice(6);
      }
      if (!data) continue;
      e.data = JSON.parse(data);
      this.events.push(e);
      for (const w of [...this.waiters]) {
        if (w.pred(e)) {
          clearTimeout(w.timer);
          this.waiters.splice(this.waiters.indexOf(w), 1);
          w.resolve(e);
        }
      }
    }
  }

  /** Wait for the next event (from now on) that matches. */
  next(pred: (e: SseEvent) => boolean, timeoutMs = 5000): Promise<SseEvent> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no matching event in ${timeoutMs} ms`)), timeoutMs);
      this.waiters.push({ pred, resolve, timer });
    });
  }

  /** The first event so far that matches, or wait for one. */
  first(pred: (e: SseEvent) => boolean, timeoutMs = 5000): Promise<SseEvent> {
    const hit = this.events.find(pred);
    return hit ? Promise.resolve(hit) : this.next(pred, timeoutMs);
  }

  close(): void {
    this.req.destroy();
  }
}
