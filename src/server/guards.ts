// Request guards and response headers (NFR-SEC1). The server binds 127.0.0.1 only; these guards
// stop DNS rebinding (Host), cross-site reads from a browser (Sec-Fetch-Site, Origin) and
// framing or sniffing (response headers).
import type { IncomingMessage, ServerResponse } from "node:http";

export const BIND_ADDRESS = "127.0.0.1";

export const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; " +
  "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": CSP,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), clipboard-read=()",
};

export interface GuardConfig {
  port: number;
}

export function allowedHosts(port: number): Set<string> {
  return new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
}

export function allowedOrigins(port: number): Set<string> {
  return new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
}

export type GuardResult = { ok: true } | { ok: false; status: number; reason: string };

/** Decide whether a request may be served at all. */
export function checkRequest(req: IncomingMessage, port: number): GuardResult {
  const host = req.headers.host;
  if (!host || !allowedHosts(port).has(host)) return { ok: false, status: 403, reason: "forbidden host" };
  if (req.method !== "GET" && req.method !== "HEAD") return { ok: false, status: 405, reason: "method not allowed" };
  const url = req.url ?? "/";
  if (url.startsWith("/api/")) {
    const site = req.headers["sec-fetch-site"];
    if (site === "cross-site" || site === "same-site") return { ok: false, status: 403, reason: "cross-site request" };
    const origin = req.headers.origin;
    if (origin !== undefined && !allowedOrigins(port).has(origin)) return { ok: false, status: 403, reason: "foreign origin" };
  }
  return { ok: true };
}

/** The reveal header on a same-origin request (spec section 11.2). */
export function revealAllowed(req: IncomingMessage, port: number): boolean {
  if (req.headers["x-kcv-reveal"] !== "1") return false;
  const site = req.headers["sec-fetch-site"];
  if (site !== undefined && site !== "same-origin") return false;
  const origin = req.headers.origin;
  return origin === undefined || allowedOrigins(port).has(origin);
}

export function send(res: ServerResponse, status: number, body: unknown, type = "application/json; charset=utf-8", extra: Record<string, string> = {}): void {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === "string" ? body : JSON.stringify(body), "utf8");
  res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": type, "Content-Length": String(buf.length), ...extra });
  if (res.req?.method === "HEAD") res.end();
  else res.end(buf);
}

export function sendError(res: ServerResponse, status: number, reason: string): void {
  send(res, status, { error: reason });
}
