# Exposure sweep

Date: 2026-12-25T04:24:25.188Z. Pattern: `0\.0\.0\.0|\[::\]|listen\(|--host`, over the project except dependencies, build output and fixtures.

| File | Line | Text | Why it is safe |
|---|---|---|---|
| docs/tasks.md | 83 | `- [x] **T5.3 Exposure sweep.** Search the project for '0.0.0.0', '[::]', 'listen(' and '--host'. Prove with 'ss' that the running server lis` | documentation |
| src/server/app.ts | 45 | `listen(port: number): Promise<{ address: string; port: number; url: string }>;` | App.listen, the wrapper that calls server.listen with BIND_ADDRESS |
| src/server/app.ts | 203 | `listen(p: number) {` | App.listen, the wrapper that calls server.listen with BIND_ADDRESS |
| src/server/app.ts | 206 | `server.listen({ host: BIND_ADDRESS, port: p, exclusive: true }, () => {` | binds BIND_ADDRESS (127.0.0.1) |
| src/server/serve.ts | 43 | `info = await app.listen(o.port);` | calls App.listen, which binds 127.0.0.1 |
| src/web/lib/api.ts | 52 | `function listen(es: EventSource, kind: StreamEvent["kind"]): void {` | an EventSource listener helper in the browser, not a socket |
| src/web/lib/api.ts | 72 | `for (const k of ["snapshot", "delta", "progress", "heartbeat"] as const) listen(es, k);` | an EventSource listener helper in the browser, not a socket |
| tests/e2e/bench.spec.ts | 23 | `url = (await app.listen(0)).url;` | test code |
| tests/e2e/harness.ts | 23 | `const { url } = await app.listen(0);` | test code |
| tests/e2e/manifest.spec.ts | 13 | `const { url } = await app.listen(0);` | test code |
| tests/helpers/http.ts | 13 | `const { port } = await app.listen(0);` | test code |
| tests/integration/cli.test.ts | 14 | `for (const f of [["--host", "0.0.0.0"], ["--bind", "0.0.0.0"], ["--address", "::"], ["--listen", "0.0.0.0:4680"]]) {` | a test input that must be refused, or a test assertion |
| tests/integration/doctor.test.ts | 66 | `const r = spawnSync(process.execPath, ["--import", "tsx", join(REPO, "src", "cli", "kcv.ts"), "doctor", "--bind", "0.0.0.0"], { encoding: "u` | a test input that must be refused, or a test assertion |
| tests/integration/exposure.test.ts | 11 | `const PATTERN = /0\.0\.0\.0\|\[::\]\|listen\(\|--host/;` | a test input that must be refused, or a test assertion |
| tests/integration/exposure.test.ts | 16 | `if (file.startsWith("tests/")) return /0\.0\.0\.0\|\[::\]\|--host/.test(line) ? "a test input that must be refused, or a test assertion" : "te` | a test input that must be refused, or a test assertion |
| tests/integration/server.test.ts | 47 | `if (/0\.0\.0\.0\|\[::\]\|--host\|--bind\|host:\s*["'](?!127\.0\.0\.1)/.test(src)) hits.push(p);` | a test input that must be refused, or a test assertion |
| tests/integration/server.test.ts | 58 | `for (const host of ["evil.test", 'evil.test:${s.port}', '127.0.0.1:${s.port + 1}', "localhost", '0.0.0.0:${s.port}']) {` | a test input that must be refused, or a test assertion |

## Listening sockets of a running server

From the socket table (/proc/net/tcp and tcp6 on Linux, lsof on macOS) for the server's port: 127.0.0.1.

```
LISTEN 0      511    127.0.0.1:33233 0.0.0.0:*
```

Result: pass.
