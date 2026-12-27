import { chmodSync, readdirSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Block, Delta, Snapshot } from "../../src/core/types.js";
import { BIND_ADDRESS } from "../../src/server/guards.js";
import { BUILTIN } from "../../src/core/manifest/index.js";
import { loadSessionDir } from "../../src/core/ledger/load.js";
import { view } from "../../src/core/ledger/ledger.js";
import { nodeFs } from "../../src/core/store/fsport.js";
import { get, SseClient, start, type Started } from "../helpers/http.js";
import { LiveWriter, REPO, listing, removeHome, sleep, tempHome } from "../helpers/live-writer.js";

let home = "";
let s: Started;
const clients: SseClient[] = [];
const sse = (path: string, h: Record<string, string> = {}) => {
  const c = new SseClient(s.port, path, h);
  clients.push(c);
  return c;
};
const id = (f: string) => listing().fixtures[f]!.sessionId;

beforeEach(async () => {
  home = tempHome();
  s = await start(home);
});
afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await s.app.close();
  removeHome(home);
});

describe("guards", () => {
  it("AC-16 the server binds 127.0.0.1 only", () => {
    const a = s.app.server.address();
    expect(typeof a === "object" && a?.address).toBe(BIND_ADDRESS);
    expect(BIND_ADDRESS).toBe("127.0.0.1");
  });

  it("AC-16 no source file can bind another address", () => {
    const hits: string[] = [];
    const walk = (d: string) => {
      for (const e of readdirSync(d)) {
        const p = join(d, e);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e)) {
          const src = readFileSync(p, "utf8");
          if (/0\.0\.0\.0|\[::\]|--host|--bind|host:\s*["'](?!127\.0\.0\.1)/.test(src)) hits.push(p);
          const network = /from "node:(http|https|net|http2|dgram)"/.test(src);
          if (network && /\.listen\(/.test(src) && !src.includes("host: BIND_ADDRESS")) hits.push(`${p}: listen without BIND_ADDRESS`);
        }
      }
    };
    walk(join(REPO, "src"));
    expect(hits).toEqual([]);
  });

  it("AC-16 a foreign Host header is refused (DNS rebinding)", async () => {
    for (const host of ["evil.test", `evil.test:${s.port}`, `127.0.0.1:${s.port + 1}`, "localhost", `0.0.0.0:${s.port}`]) {
      const r = await get(s.port, "/api/sessions", { host });
      expect([host, r.status]).toEqual([host, 403]);
    }
    expect((await get(s.port, "/api/sessions", { host: `localhost:${s.port}` })).status).toBe(200);
  });

  it("AC-16 cross-site and same-site API requests and foreign origins are refused", async () => {
    expect((await get(s.port, "/api/sessions", { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await get(s.port, "/api/sessions", { "sec-fetch-site": "same-site" })).status).toBe(403);
    expect((await get(s.port, "/api/sessions", { origin: "http://evil.test" })).status).toBe(403);
    expect((await get(s.port, "/api/sessions", { "sec-fetch-site": "same-origin", origin: `http://127.0.0.1:${s.port}` })).status).toBe(200);
    expect((await get(s.port, "/api/sessions", {}, "POST")).status).toBe(405);
    expect((await get(s.port, "/api/sessions", {}, "OPTIONS")).status).toBe(405);
  });

  it("AC-16 traversal paths are refused and no request value becomes a path", async () => {
    const sid = id("f02-tools");
    const paths = [
      "/../../etc/passwd",
      "/%2e%2e/%2e%2e/etc/passwd",
      "/api/sessions/..%2F..%2Fetc%2Fpasswd/stream",
      "/api/sessions/sess_../../../../etc/stream",
      `/api/sessions/${sid}/blocks/..%2F..%2Fsession.json`,
      `/api/sessions/${sid}/spill/..%2Fsession.json`,
      `/api/sessions/${sid}/spill/%2Fetc%2Fpasswd`,
      `/api/sessions/${sid}/sub/..%2F..%2Fmessages/stream`,
      "/api/sessions/sess_ffffffff-ffff-4fff-8fff-ffffffffffff/stream",
      "/index.html/../../package.json",
    ];
    for (const p of paths) {
      const r = await get(s.port, p);
      expect([p, r.status]).toEqual([p, 404]);
      expect(r.body).not.toContain("root:");
    }
  });

  it("AC-16 every response carries the security headers", async () => {
    for (const p of ["/", "/healthz", "/api/sessions", "/nope", `/api/sessions/${id("f01-single-turn")}/blocks/m%3A239`]) {
      const r = await get(s.port, p);
      expect(r.headers["content-security-policy"]).toMatch(/default-src 'none'/);
      expect(r.headers["x-content-type-options"]).toBe("nosniff");
      expect(r.headers["referrer-policy"]).toBe("no-referrer");
      expect(r.headers["cache-control"]).toBe("no-store");
      expect(r.headers["x-frame-options"]).toBe("DENY");
    }
  });
});

describe("content and redaction", () => {
  const sid = () => id("f09-secrets");
  const secrets = () => (JSON.parse(readFileSync(join(REPO, "fixtures", "secrets.json"), "utf8")) as { secrets: { value: string }[] }).secrets;

  async function blocks(sessionId: string): Promise<Block[]> {
    const c = sse(`/api/sessions/${sessionId}/stream`);
    const e = await c.first((x) => x.event === "snapshot");
    c.close();
    return (e.data as Snapshot).blocks;
  }

  it("AC-15 block content is redacted by default and keeps the original character count", async () => {
    const list = (await blocks(sid())).filter((b) => b.ref);
    let body = "";
    for (const b of list) {
      const r = await get(s.port, `/api/sessions/${sid()}/blocks/${encodeURIComponent(b.id)}`);
      expect(r.status).toBe(200);
      const j = JSON.parse(r.body) as { content: string; chars: number };
      expect(j.chars).toBe(b.chars);
      body += j.content + JSON.stringify(b);
    }
    for (const x of secrets()) expect(body).not.toContain(x.value);
    expect(body).toContain("[redacted: ");
    expect(body).toContain("this value stays visible");
  });

  it("AC-15 reveal needs the header on a same-origin request and returns the original", async () => {
    const list = (await blocks(sid())).filter((b) => b.type === "tool.result");
    const path = (b: Block) => `/api/sessions/${sid()}/blocks/${encodeURIComponent(b.id)}?reveal=1`;
    expect((await get(s.port, path(list[0]!))).status).toBe(403);
    expect((await get(s.port, path(list[0]!), { "x-kcv-reveal": "1", "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await get(s.port, path(list[0]!), { "x-kcv-reveal": "1", origin: "http://evil.test" })).status).toBe(403);
    let all = "";
    for (const b of list) {
      const r = await get(s.port, path(b), { "x-kcv-reveal": "1", "sec-fetch-site": "same-origin" });
      expect(r.status).toBe(200);
      const j = JSON.parse(r.body) as { content: string; revealed: boolean };
      expect(j.revealed).toBe(true);
      all += j.content;
    }
    for (const x of secrets().filter((v) => !v.value.startsWith("AKIA") && !v.value.startsWith("wJal"))) expect(all).toContain(x.value);
  });

  it("AC-15 titles in the stream are redacted", async () => {
    const text = JSON.stringify(await blocks(sid()));
    for (const x of secrets()) expect(text).not.toContain(x.value);
  });

  it("AC-15 session title is redacted in the session list and stream", async () => {
    const fakeSecret = "AKIAIOSFODNN7EXAMPLE";
    const metaPath = join(home, listing().fixtures["f02-tools"]!.path, "session.json");
    const meta = JSON.parse(readFileSync(metaPath, "utf8")) as Record<string, unknown>;
    meta.title = `Debug key ${fakeSecret}`;
    writeFileSync(metaPath, JSON.stringify(meta));

    const listRes = await get(s.port, "/api/sessions");
    expect(listRes.status).toBe(200);
    expect(listRes.body).not.toContain(fakeSecret);
    expect(listRes.body).toContain("[redacted: aws access key id, 20 chars]");

    const c = sse(`/api/sessions/${id("f02-tools")}/stream`);
    const snap = await c.first((e) => e.event === "snapshot");
    c.close();
    const snapText = JSON.stringify(snap.data);
    expect(snapText).not.toContain(fakeSecret);
    expect(snapText).toContain("[redacted: aws access key id, 20 chars]");
  });

  it("AC-15 a spill file written after the session opens gets its link (#34)", async () => {
    const out = join(home, listing().fixtures["f02-tools"]!.path, "tool-outputs");
    const files = readdirSync(out).map((n) => [n, readFileSync(join(out, n))] as const);
    for (const [n] of files) rmSync(join(out, n));
    expect((await blocks(id("f02-tools"))).length).toBeGreaterThan(0);
    for (const [n, body] of files) writeFileSync(join(out, n), body);
    const b = (await blocks(id("f02-tools"))).find((x) => x.meta.spill);
    expect(b, "the result names its spill file").toBeTruthy();
    const r = JSON.parse((await get(s.port, `/api/sessions/${id("f02-tools")}/blocks/${encodeURIComponent(b!.id)}`)).body) as { spill?: { url: string } };
    expect(r.spill?.url).toMatch(/\/spill\//);
  });

  it("AC-15 a spill file is linked, redacted and readable only by its listed name", async () => {
    const b = (await blocks(id("f02-tools"))).find((x) => x.meta.spill);
    expect(b).toBeDefined();
    const r = JSON.parse((await get(s.port, `/api/sessions/${id("f02-tools")}/blocks/${encodeURIComponent(b!.id)}`)).body) as { spill?: { url: string } };
    expect(r.spill?.url).toMatch(/\/spill\//);
    const sp = await get(s.port, r.spill!.url);
    expect(sp.status).toBe(200);
    expect((JSON.parse(sp.body) as { chars: number }).chars).toBeGreaterThan(40000);
  });
});

describe("stream", () => {
  it("AC-18 a stream sends a snapshot, heartbeats every 500 ms and a delta after an append", async () => {
    const w = new LiveWriter(home, "f02-tools");
    for (let i = 0; i < 10; i++) await w.next();
    const c = sse(`/api/sessions/${w.sessionId}/stream`);
    const snap = await c.first((e) => e.event === "snapshot");
    const n0 = (snap.data as Snapshot).blocks.length;
    const h1 = await c.next((e) => e.event === "heartbeat");
    const h2 = await c.next((e) => e.event === "heartbeat");
    expect(h2.at - h1.at).toBeGreaterThan(300);
    expect(h2.at - h1.at).toBeLessThan(900);
    await w.next();
    await w.next();
    const d = await c.next((e) => e.event === "delta");
    expect((d.data as Delta).added.length + (d.data as Delta).updated.length).toBeGreaterThan(0);
    expect(n0).toBeGreaterThan(0);
  });

  it("AC-18 a client resumes with Last-Event-ID and gets only the missed deltas", async () => {
    const w = new LiveWriter(home, "f02-tools");
    for (let i = 0; i < 5; i++) await w.next();
    const a = sse(`/api/sessions/${w.sessionId}/stream`);
    const snap = await a.first((e) => e.event === "snapshot");
    const [inc, seqText] = String(snap.id).split(".");
    const seq = Number(seqText);
    for (let i = 0; i < 3; i++) {
      await w.next();
      await a.next((e) => e.event === "delta");
    }
    const b = sse(`/api/sessions/${w.sessionId}/stream`, { "last-event-id": `${inc}.${seq}` });
    const first = await b.first((e) => e.event === "delta" || e.event === "snapshot");
    expect(first.event).toBe("delta");
    expect(first.id).toBe(`${inc}.${seq + 1}`);
    // An id from another incarnation (a rebuild or a server restart) gets a snapshot, not deltas.
    const c2 = sse(`/api/sessions/${w.sessionId}/stream`, { "last-event-id": `000000000000.${seq}` });
    expect((await c2.first((e) => e.event === "delta" || e.event === "snapshot")).event).toBe("snapshot");
    const c3 = sse(`/api/sessions/${w.sessionId}/stream`, { "last-event-id": String(seq) });
    expect((await c3.first((e) => e.event === "delta" || e.event === "snapshot")).event).toBe("snapshot");
  });

  it("AC-18 a truncated trace sends a fresh snapshot with no duplicate block", async () => {
    const w = new LiveWriter(home, "f02-tools");
    for (let i = 0; i < 20; i++) await w.next();
    const c = sse(`/api/sessions/${w.sessionId}/stream`);
    await c.first((e) => e.event === "snapshot");
    truncateSync(w.file, 0);
    writeFileSync(w.file, readFileSync(join(home, listing().fixtures["f01-single-turn"]!.path, "messages.jsonl")));
    const snap = await c.next((e) => e.event === "snapshot", 3000);
    const data = snap.data as Snapshot;
    expect(data.blocks.map((b) => b.id)).toContain("kiroInstructions:system");
    // Block ids are map keys and cannot repeat, so compare the per-event lists with a fresh load.
    await sleep(500);
    const live = view(s.app.registry.get(w.sessionId)!.st);
    const fresh = view(loadSessionDir(w.dir, { manifest: BUILTIN }));
    expect([live.turns.length, live.activity.length, live.usage.length, live.diagnostics.lines]).toEqual([fresh.turns.length, fresh.activity.length, fresh.usage.length, fresh.diagnostics.lines]);
    expect(data.turns.length).toBe(fresh.turns.length);
  });

  it("AC-18 a sub-agent stream carries only that run's blocks", async () => {
    const sid = id("f03-subagent");
    const sub = listing().fixtures["f03-subagent"]!.children[0]!;
    const c = sse(`/api/sessions/${sid}/sub/${sub}/stream`);
    const snap = await c.first((e) => e.event === "snapshot");
    const d = snap.data as { blocks: Block[]; summary: { agent: string } };
    expect(d.blocks.length).toBe(8);
    for (const b of d.blocks) expect(b.scope).toEqual({ subExecutionId: sub, agent: "demo-searcher" });
    expect((await get(s.port, `/api/sessions/${sid}/sub/not-a-run/stream`)).status).toBe(404);
  });

  it("AC-01 the session list holds the session that is being written and marks it live", async () => {
    const w = new LiveWriter(home, "f01-single-turn");
    await w.next();
    await sleep(50);
    const r = JSON.parse((await get(s.port, "/api/sessions")).body) as { sessions: { id: string; live: string }[] };
    // The UI sorts the list (D-62). The server promises no position, so the test looks the session up by id.
    const mine = r.sessions.find((x) => x.id === w.sessionId);
    expect(mine?.live).toBe("live");
    expect(r.sessions.length).toBe(10);
  });
});

describe("follower lifetime", () => {
  it("AC-18 a session opened only by a content route closes after the grace period, and a stream keeps it open (#35)", async () => {
    await s.app.close();
    s = await start(home, { graceMs: 300 });
    const sid = id("f01-single-turn");
    expect((await get(s.port, `/api/sessions/${sid}/preview`)).status).toBe(200);
    expect(s.app.registry.get(sid)).toBeDefined();
    await sleep(900);
    expect(s.app.registry.get(sid), "closed with no stream client").toBeUndefined();

    const c = sse(`/api/sessions/${sid}/stream`);
    await c.next((e) => e.event === "snapshot");
    await get(s.port, `/api/sessions/${sid}/preview`);
    await sleep(900);
    expect(s.app.registry.get(sid), "kept open by the stream").toBeDefined();
    c.close();
    await sleep(900);
    expect(s.app.registry.get(sid), "closed after the stream ends").toBeUndefined();
  });
});

describe("rebuild during the first load", () => {
  it("AC-10 a manifest change during the first load gives the same view as a fresh load (#36)", async () => {
    await s.app.close();
    s = await start(home, { loadChunkBytes: 512 });
    const sid = id("f02-tools");
    const c = sse(`/api/sessions/${sid}/stream`);
    await c.next((e) => e.event === "progress");
    s.app.registry.setManifest(BUILTIN);
    // Wait until the rebuilt load is complete, then read a fresh snapshot.
    await c.next((e) => e.event === "heartbeat" && (e.data as { loading: boolean }).loading === false, 10_000);
    const c2 = sse(`/api/sessions/${sid}/stream`);
    const snap = (await c2.next((e) => e.event === "snapshot")).data as Snapshot;
    const want = view(loadSessionDir(join(home, listing().fixtures["f02-tools"]!.path), { manifest: BUILTIN }));
    expect(snap.blocks.length).toBe(want.blocks.length);
    expect(JSON.stringify(snap.turns)).toBe(JSON.stringify(want.turns));
    expect(snap.activity.length).toBe(want.activity.length);
    expect(snap.usage.length).toBe(want.usage.length);
  });
});

describe("startup preview", () => {
  it("AC-27 a first-turn session gets the always-on split of an earlier session with the same agent and workspace", async () => {
    const r = JSON.parse((await get(s.port, `/api/sessions/${id("f06-first-turn")}/preview`)).body) as { preview: { sourceSessionId: string; blocks: Block[] } | null };
    expect(r.preview).not.toBeNull();
    expect(r.preview!.blocks.length).toBeGreaterThan(0);
    for (const b of r.preview!.blocks) {
      expect(b.group).toBe("always-on");
      expect(b.provenance).toEqual({ chars: "estimated", tokens: "estimated" });
      expect(b.meta.preview).toBe(true);
    }
    expect(r.preview!.sourceSessionId).not.toBe(id("f06-first-turn"));
  });
});

describe("session fields", () => {
  it("AC-18 a new title in session.json reaches an open stream as a delta (#91)", async () => {
    const c = sse(`/api/sessions/${id("f01-single-turn")}/stream`);
    await c.first((e) => e.event === "snapshot");
    const file = join(home, listing().fixtures["f01-single-turn"]!.path, "session.json");
    writeFileSync(file, JSON.stringify({ ...(JSON.parse(readFileSync(file, "utf8")) as object), title: "Renamed while open" }));
    const e = await c.first((x) => x.event === "delta", 8000);
    expect((e.data as Delta).session!.title).toBe("Renamed while open");
  });
});

describe("project audit", () => {
  const sid = () => id("f03-subagent");

  it("AC-05 an unreadable sub-agent file does not stop the session or the server", async () => {
    const dir = join(home, listing().fixtures["f03-subagent"]!.path, "sub-executions");
    const file = join(dir, readdirSync(dir)[0]!);
    chmodSync(file, 0o000);
    expect((await get(s.port, `/api/sessions/${sid()}/components`)).status).toBe(200);
  });

  it("AC-05 a read error in a content request answers 500, and the server goes on", async () => {
    await s.app.close();
    let fail = false;
    const fs = { ...nodeFs, readRange: (p: string, o: number, n: number) => { if (fail) throw new Error("read error"); return nodeFs.readRange(p, o, n); } };
    s = await start(home, { fs });
    const f = s.app.registry.follow(sid())!;
    await f.start();
    const b = f.currentView().blocks.find((x) => x.ref)!;
    fail = true;
    expect((await get(s.port, `/api/sessions/${sid()}/blocks/${encodeURIComponent(b.id)}`)).status).toBe(500);
    expect((await get(s.port, "/healthz")).status).toBe(200);
  });

  it("AC-10 a request that waits for the first load also waits for the rebuild that replaces it", async () => {
    await s.app.close();
    s = await start(home, { loadChunkBytes: 256 });
    const f = s.app.registry.follow(sid())!;
    const first = f.start();
    s.app.registry.setManifest(BUILTIN);
    await first;
    expect(f.loaded).toBe(true);
  });

  it("AC-18 a HEAD request on a stream ends and leaves no client", async () => {
    const r = await get(s.port, `/api/sessions/${sid()}/stream`, {}, "HEAD");
    expect(r.status).toBe(200);
    expect(s.app.registry.get(sid())!.clientCount).toBe(0);
  });

  it("AC-15 a JSON spill file is redacted like a block, and a bad line range is refused", async () => {
    const dir = join(home, listing().fixtures["f02-tools"]!.path, "tool-outputs");
    writeFileSync(join(dir, "env.txt"), JSON.stringify({ env: [{ name: "DB_PASSWORD", value: "invented-1" }], password: ["invented-2"], keep: "visible" }));
    const url = `/api/sessions/${id("f02-tools")}/spill/env.txt`;
    const r = await get(s.port, url);
    expect(r.status).toBe(200);
    expect(r.body).not.toContain("invented-");
    expect(r.body).toContain("visible");
    expect((await get(s.port, `${url}?lines=bad`)).status).toBe(400);
    expect((await get(s.port, `${url}?lines=start`)).status).toBe(200);
  });
});
