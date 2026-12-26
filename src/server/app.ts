// The HTTP application (spec section 11.2). Binds 127.0.0.1 only; there is no option to change it.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { viewerVersion } from "../core/version.js";
import { CHECKED_KIRO_CLI } from "../core/adapter/kiro3.js";
import { ManifestWatcher } from "../core/manifest/watch.js";
import { listSessions } from "../core/store/discovery.js";
import { nodeFs, type FsPort } from "../core/store/fsport.js";
import { SESSION_ID_RE, SUB_ID_RE } from "../core/store/ids.js";
import { listComponents, readComponent } from "./components.js";
import { readContent, readSpill, type LineSelection } from "./content.js";
import { BIND_ADDRESS, checkRequest, revealAllowed, send, sendError } from "./guards.js";
import { PreviewCache } from "./preview-cache.js";
import { openStream, Registry } from "./registry.js";
import { loadStatic, PLACEHOLDER_PAGE } from "./static.js";

interface AppOptions {
  kiroHome: string;
  /** User manifest path. Defaults to $XDG_CONFIG_HOME or ~/.config, then kirocli-context-viewer/block-types.json. */
  manifestPath?: string;
  /** Directory of the built UI. */
  webRoot?: string;
  fs?: FsPort;
  pollMs?: number;
  /** How long a session stays open with no stream client. Default 10 s. */
  graceMs?: number;
  /** Bytes read per step of the first load. Default 4 MB. Tests use a small value to make many steps. */
  loadChunkBytes?: number;
  /** Called for each request with method, route pattern and status. Never receives content. */
  onRequest?: (method: string, route: string, status: number) => void;
}

function defaultManifestPath(): string {
  const base = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "kirocli-context-viewer", "block-types.json");
}

const SPILL_NAME = /^[\w.-]{1,255}$/;

export interface App {
  server: Server;
  registry: Registry;
  manifest: ManifestWatcher;
  listen(port: number): Promise<{ address: string; port: number; url: string }>;
  close(): Promise<void>;
}

function decode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

/** Run `fn` when the first load is complete. A failure answers 500 and never stops the server. */
function whenLoaded(f: { start(): Promise<void> }, res: ServerResponse, fn: () => void): void {
  f.start()
    .then(fn)
    .catch(() => {
      if (res.headersSent) res.end();
      else sendError(res, 500, "internal error");
    });
}

/** `?lines=start` is the first look at a long text; `?lines=100-200` is a range. Null when it is neither. */
function lineSelection(params: URLSearchParams): LineSelection | null {
  const v = params.get("lines");
  if (v === null) return {};
  if (v === "start") return { look: true };
  const m = /^(\d{1,9})-(\d{1,9})$/.exec(v);
  return m && Number(m[1]) < Number(m[2]) ? { range: { from: Number(m[1]), to: Number(m[2]) } } : null;
}

export function createApp(o: AppOptions): App {
  const fs = o.fs ?? nodeFs;
  const manifest = new ManifestWatcher(o.manifestPath ?? defaultManifestPath(), { fs });
  const registryOpts: { pollMs?: number; graceMs?: number; loadChunkBytes?: number } = {};
  if (o.pollMs !== undefined) registryOpts.pollMs = o.pollMs;
  if (o.graceMs !== undefined) registryOpts.graceMs = o.graceMs;
  if (o.loadChunkBytes !== undefined) registryOpts.loadChunkBytes = o.loadChunkBytes;
  const registry = new Registry(o.kiroHome, manifest.current, fs, registryOpts);
  manifest.on("change", (m) => registry.setManifest(m));
  const files = loadStatic(o.webRoot);
  const previews = new PreviewCache(fs);
  let port = 0;

  const handle = (req: IncomingMessage, res: ServerResponse): string => {
    const g = checkRequest(req, port);
    if (!g.ok) {
      sendError(res, g.status, g.reason);
      return "guard";
    }
    const raw = req.url ?? "/";
    const q = raw.indexOf("?");
    const path = q >= 0 ? raw.slice(0, q) : raw;
    const params = new URLSearchParams(q >= 0 ? raw.slice(q + 1) : "");
    /** Does the request ask for a reveal? Null when it may not: the answer is sent. */
    const wantsReveal = (): boolean | null => {
      if (params.get("reveal") !== "1") return false;
      if (revealAllowed(req, port)) return true;
      sendError(res, 403, "reveal needs the X-KCV-Reveal: 1 header on a same-origin request");
      return null;
    };
    if (path === "/healthz") {
      send(res, 200, { ok: true });
      return "/healthz";
    }
    if (path === "/api/manifest") {
      const m = registry.currentManifest();
      const body: Record<string, unknown> = { version: m.version, manifest: m.manifest, viewerVersion: viewerVersion(), checkedKiroCli: CHECKED_KIRO_CLI };
      if (m.userError) body.userError = m.userError;
      send(res, 200, body);
      return "/api/manifest";
    }
    if (path === "/api/sessions") {
      const list = listSessions(o.kiroHome, { fs }).map((e) => registry.get(e.id)?.header(registry.headers) ?? registry.headers.header(e));
      send(res, 200, { sessions: list });
      return "/api/sessions";
    }
    const parts = path.split("/");
    if (parts[1] === "api" && parts[2] === "sessions" && parts.length >= 5) {
      const id = decode(parts[3] ?? "");
      if (!id || !SESSION_ID_RE.test(id)) {
        sendError(res, 404, "no such session");
        return "/api/sessions/:id";
      }
      const f = registry.follow(id);
      if (!f) {
        sendError(res, 404, "no such session");
        return "/api/sessions/:id";
      }
      if (parts[4] === "stream" && parts.length === 5) {
        openStream(res);
        const last = req.headers["last-event-id"];
        if (req.method === "HEAD") res.end();
        else f.attach(res, typeof last === "string" && last.length <= 64 ? { lastEventId: last } : {});
        return "/api/sessions/:id/stream";
      }
      if (parts[4] === "sub" && parts[6] === "stream" && parts.length === 7) {
        const sub = decode(parts[5] ?? "");
        if (!sub || !SUB_ID_RE.test(sub) || !f.entry.subExecutions.concat([...f.st.children.keys(), ...f.st.subs.keys()]).includes(sub)) {
          sendError(res, 404, "no such sub-agent run");
          return "/api/sessions/:id/sub/:sub/stream";
        }
        openStream(res);
        if (req.method === "HEAD") res.end();
        else f.attach(res, { sub });
        return "/api/sessions/:id/sub/:sub/stream";
      }
      if (parts[4] === "blocks" && parts.length === 6) {
        const blockId = decode(parts[5] ?? "");
        const reveal = wantsReveal();
        if (reveal === null) return "/api/sessions/:id/blocks/:block";
        const lines = lineSelection(params);
        if (!lines) {
          sendError(res, 400, "lines must be start or <from>-<to>");
          return "/api/sessions/:id/blocks/:block";
        }
        whenLoaded(f, res, () => {
          const v = f.currentView();
          const b = blockId ? (v.blocks.find((x) => x.id === blockId) ?? Object.values(v.children).flat().find((x) => x.id === blockId)) : undefined;
          if (!b) return sendError(res, 404, "no such block");
          const r = readContent(f.entry, b, { reveal, fs, sessionId: id, ...lines });
          if (r.ok) send(res, 200, r.body);
          else sendError(res, r.status, r.reason);
        });
        return "/api/sessions/:id/blocks/:block";
      }
      if (parts[4] === "components" && parts.length === 5) {
        whenLoaded(f, res, () => send(res, 200, { components: listComponents(f.currentView()) }));
        return "/api/sessions/:id/components";
      }
      if (parts[4] === "components" && parts.length === 6) {
        const componentId = decode(parts[5] ?? "");
        const reveal = wantsReveal();
        if (reveal === null) return "/api/sessions/:id/components/:component";
        whenLoaded(f, res, () => {
          const c = componentId ? readComponent(f.entry, f.currentView(), componentId, { reveal, fs, sessionId: id }) : null;
          if (c) send(res, 200, c);
          else sendError(res, 404, "no such component");
        });
        return "/api/sessions/:id/components/:component";
      }
      if (parts[4] === "preview" && parts.length === 5) {
        const all = listSessions(o.kiroHome, { fs });
        previews.get(f.entry, all, registry.currentManifest()).then(
          (preview) => send(res, 200, { preview }),
          () => sendError(res, 500, "internal error"),
        );
        return "/api/sessions/:id/preview";
      }
      if (parts[4] === "spill" && parts.length === 6) {
        const name = decode(parts[5] ?? "");
        const reveal = wantsReveal();
        if (reveal === null) return "/api/sessions/:id/spill/:name";
        if (!name || !SPILL_NAME.test(name)) {
          sendError(res, 404, "no such tool output");
          return "/api/sessions/:id/spill/:name";
        }
        const lines = lineSelection(params);
        if (!lines) {
          sendError(res, 400, "lines must be start or <from>-<to>");
          return "/api/sessions/:id/spill/:name";
        }
        const r = readSpill(f.entry, name, { reveal, fs, ...lines });
        if (r.ok) send(res, 200, r.body);
        else sendError(res, r.status, r.reason);
        return "/api/sessions/:id/spill/:name";
      }
      sendError(res, 404, "not found");
      return "/api/sessions/:id/*";
    }
    if (path.startsWith("/api/")) {
      sendError(res, 404, "not found");
      return "/api/*";
    }
    const file = files.get(path);
    if (file) {
      send(res, 200, file.body, file.type);
      return "static";
    }
    if (path === "/") {
      send(res, 200, PLACEHOLDER_PAGE, "text/html; charset=utf-8");
      return "placeholder";
    }
    sendError(res, 404, "not found");
    return "static";
  };

  const server = createServer((req, res) => {
    let route = "?";
    try {
      route = handle(req, res);
    } catch {
      if (!res.headersSent) sendError(res, 500, "internal error");
      else res.end();
      route = "error";
    }
    res.on("finish", () => o.onRequest?.(req.method ?? "?", route, res.statusCode));
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 0; // streams are long-lived

  return {
    server,
    registry,
    manifest,
    listen(p: number) {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen({ host: BIND_ADDRESS, port: p, exclusive: true }, () => {
          const a = server.address() as AddressInfo;
          port = a.port;
          manifest.start();
          resolve({ address: a.address, port: a.port, url: `http://${BIND_ADDRESS}:${a.port}/` });
        });
      });
    },
    close() {
      manifest.stop();
      registry.stop();
      return new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    },
  };
}
