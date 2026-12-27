// The parts of a block on the stream and the range reads (spec section 11.2, D-108, D-131).
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Block, BlockContent, Snapshot } from "../../src/core/types.js";
import { get, SseClient, start, type Started } from "../helpers/http.js";
import { removeHome } from "../helpers/live-writer.js";
import { SAMPLE_ID, SAMPLE_SECRET, writeSampleSessions } from "../helpers/sample-session.js";

let home = "";
let s: Started;
const base = `/api/sessions/${SAMPLE_ID}`;

beforeAll(async () => {
  home = mkdtempSync(join(tmpdir(), "kcv-block-reads-"));
  writeSampleSessions(home);
  s = await start(home);
});
afterAll(async () => {
  await s.app.close();
  removeHome(home);
});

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
