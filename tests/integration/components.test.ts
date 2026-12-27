// The component routes and the range reads (spec section 11.2, D-107, D-108).
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Block, BlockContent, ComponentDetail, ComponentSummary, Snapshot } from "../../src/core/types.js";
import { get, SseClient, start, type Started } from "../helpers/http.js";
import { removeHome } from "../helpers/live-writer.js";
import { FIRST_TURN_ID, SAMPLE_ID, SAMPLE_SECRET, writeSampleSessions } from "../helpers/sample-session.js";

let home = "";
let s: Started;
const base = `/api/sessions/${SAMPLE_ID}`;

beforeAll(async () => {
  home = mkdtempSync(join(tmpdir(), "kcv-components-"));
  writeSampleSessions(home);
  s = await start(home);
});
afterAll(async () => {
  await s.app.close();
  removeHome(home);
});

async function detail(id: string, session = SAMPLE_ID): Promise<ComponentDetail> {
  const r = await get(s.port, `/api/sessions/${session}/components/${encodeURIComponent(id)}`);
  expect(r.status).toBe(200);
  return JSON.parse(r.body) as ComponentDetail;
}

async function snapshot(): Promise<Snapshot> {
  const c = new SseClient(s.port, `${base}/stream`);
  const snap = (await c.first((e) => e.event === "snapshot")).data as Snapshot;
  c.close();
  return snap;
}

async function longResult(): Promise<Block> {
  return (await snapshot()).blocks.find((b) => b.call?.target.startsWith("npm test") && b.call.id !== b.id)!;
}

describe("the stream", () => {
  it("AC-22 names the sections of a skill and the tools of a loaded schema, and nothing else (D-131)", async () => {
    const withParts = (await snapshot()).blocks.filter((b) => b.parts);
    expect(withParts.map((b) => b.type).sort()).toEqual(["skill.body", "tools.loaded_specs"]);
    expect(withParts.find((b) => b.type === "skill.body")!.parts!.map((p) => p.name)).toEqual(["frontend-design", "Steps"]);
    const tools = withParts.find((b) => b.type === "tools.loaded_specs")!;
    expect(tools.parts).toEqual([{ name: "search_docs", server: "docs-server", chars: tools.chars }]);
  });
});

describe("components", () => {
  it("AC-22 the list names every component once, with its loads", async () => {
    const r = await get(s.port, `${base}/components`);
    const list = (JSON.parse(r.body) as { components: ComponentSummary[] }).components;
    const ids = list.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ["system", "specs:builtin", "specs:mcp", "skill:frontend-design", "hook:eslint-PostToolUse", "server:docs-server", "unattributed"]) expect(ids).toContain(id);
    const testing = list.find((c) => c.name === "testing.md")!;
    expect(testing.loads).toMatchObject([{ turnIndex: 7 }]);
    const standards = list.find((c) => c.name === "coding-standards.md")!;
    expect(standards.loads).toMatchObject([{ turnIndex: 0, request: 0 }]);
  });

  it("AC-22 a steering file and a skill come with their content once", async () => {
    const f = await detail("steering:file:///home/dev/.kiro/steering/coding-standards.md");
    expect(f.content).toMatchObject({ contentType: "markdown" });
    expect(f.content!.content).toContain("# Coding standards");
    const k = await detail("skill:frontend-design");
    expect(k.content!.content).toContain("# frontend-design");
    expect(k.loads).toHaveLength(1);
    expect(k.blockIds).toHaveLength(2); // the call that loaded it and the body
    expect((await detail("system")).content!.content.length).toBeGreaterThan(1000);
  });

  it("AC-22 an MCP server lists its tools with spec size and use", async () => {
    const d = (await detail("server:docs-server")).server!;
    expect(d.calls).toBe(2);
    expect(d.tools.map((t) => [t.name, t.calls])).toEqual([["search_docs", 1], ["open_page", 1]]);
    expect(d.tools[0]!.specTokens).toBeGreaterThan(100);
    expect(d.tools[1]!.specTokens).toBeNull();
    expect(d.specTokens).toBeCloseTo(d.tools[0]!.specTokens!, 6);
    expect(d.allServersSpecTokens).toBeGreaterThan(1000);
  });

  it("AC-22 a hook lists every run with the call it probably belongs to", async () => {
    const h = (await detail("hook:eslint-PostToolUse")).hook!;
    expect(h.actionType).toBe("runCommand");
    expect(h.runs.map((r) => [r.turnIndex, r.trigger, r.callTitle])).toEqual([[4, "PostToolUse", "fs_write src/styles.css"], [5, "PostToolUse", "fs_write src/App.tsx"]]);
  });

  it("AC-22 unattributed tokens show reported against found per category", async () => {
    const u = (await detail("unattributed")).unattributed!;
    expect(u.split).toBe(true);
    const st = u.parts.find((p) => p.category === "steering")!;
    expect(st.left).toBeGreaterThan(0);
    expect(st.reported).toBeCloseTo(st.found + st.left, 6);
    expect((await detail("unattributed", FIRST_TURN_ID)).unattributed).toEqual({ split: false, parts: [] });
  });

  it("AC-16 an unknown component is a 404, and reveal needs the header", async () => {
    for (const id of ["nope", "..%2F..%2Fsession.json", "skill:other", "%E0%A4%A"]) expect((await get(s.port, `${base}/components/${id}`)).status).toBe(404);
    expect((await get(s.port, `${base}/components/system?reveal=1`)).status).toBe(403);
  });
});

describe("range reads", () => {
  it("AC-22 the first look is small and says where the heaviest part is", async () => {
    const b = await longResult();
    const url = `${base}/blocks/${encodeURIComponent(b.id)}`;
    const look = JSON.parse((await get(s.port, `${url}?lines=start`)).body) as BlockContent;
    expect(look.content).toBe("");
    expect(look.lineCount).toBe(1847);
    expect(look.parts!.reduce((n, p) => n + p.lines.length, 0)).toBe(24);
    expect(look.sections!.find((x) => x.label === "console.log output")).toMatchObject({ start: 43, end: 1843 });
    const range = JSON.parse((await get(s.port, `${url}?lines=43-45`)).body) as BlockContent;
    expect(range.parts).toEqual([{ from: 43, lines: [expect.stringMatching(/^stdout/), expect.stringMatching(/^\{ theme/)] }]);
    const whole = JSON.parse((await get(s.port, url)).body) as BlockContent;
    expect(whole.content.split("\n")).toHaveLength(1847);
    for (const bad of ["x", "5-5", "9-2", "-1-4"]) expect((await get(s.port, `${url}?lines=${bad}`)).status).toBe(400);
  });

  it("AC-15 a cut never shows a secret", async () => {
    const b = await longResult();
    const url = `${base}/blocks/${encodeURIComponent(b.id)}`;
    for (const q of ["", "?lines=start", "?lines=1840-1847", "?lines=1843-1844"]) {
      const r = await get(s.port, url + q);
      expect(r.status).toBe(200);
      expect(r.body).not.toContain(SAMPLE_SECRET);
      expect((JSON.parse(r.body) as BlockContent).redacted).toBe(true);
    }
    const shown = await get(s.port, `${url}?lines=1843-1844&reveal=1`, { "x-kcv-reveal": "1", "sec-fetch-site": "same-origin" });
    expect(shown.body).toContain(SAMPLE_SECRET);
  });
});
