// Generates fixture f10-large into a throwaway kiro home (default tmp/f10-large).
// Sessions: 10,000 blocks at 95 percent, 50,000 blocks at 95 percent, and a 50 MB trace.
// The 10,000-block session holds one 256 KB JSON tool result (call id "big-json").
// Run: npm run fixtures:large [-- <dir>]
import { createWriteStream, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { breakdown, sessionJson, text } from "../fixtures/defs/lib.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const LARGE = {
  k10: "sess_10000000-0000-4000-8000-000000010000",
  k50: "sess_10000000-0000-4000-8000-000000050000",
  mb50: "sess_10000000-0000-4000-8000-00000050a0b0",
} as const;

interface Gen {
  blocks: number;
  bigJson: boolean;
  resultChars: number;
  targetBytes?: number;
}

function json256k(): string {
  const rows = [];
  for (let i = 0; rows.join(",").length < 262_000; i++) {
    rows.push(JSON.stringify({ id: i, name: `row-${i}`, tags: ["alpha", "beta"], nested: { depth: 2, ok: i % 3 === 0, note: text(60, i) } }));
  }
  return `[${rows.join(",")}]`;
}

async function writeSession(home: string, id: string, g: Gen): Promise<number> {
  const dir = join(home, "sessions", "0a10000000000010", id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "session.json"), JSON.stringify(sessionJson({ id, title: `Large ${id.slice(-6)}`, agent: "demo-helper", model: "claude-opus-5.5", effort: "medium", workspace: "/work/large", createdAt: "2026-11-11T00:00:00.000Z", lastModifiedAt: "2026-11-11T06:00:00.000Z" })));
  const out = createWriteStream(join(dir, "messages.jsonl"));
  let t = Date.parse("2026-11-11T00:00:00.000Z");
  let bytes = 0;
  const w = (id: string, payload: Record<string, unknown>) => {
    t += 10;
    const s = JSON.stringify({ id, timestamp: new Date(t).toISOString(), payload }) + "\n";
    bytes += Buffer.byteLength(s);
    return new Promise<void>((r) => (out.write(s) ? r() : out.once("drain", () => r())));
  };
  const exec = "e1000000-0000-4000-8000-000000000001";
  await w("note", { type: "agent_note", content: "<session_context>\nThe current model is Claude Opus 5.5.\n</session_context>" });
  await w("u1", { type: "user", content: "Process the large data set.", images: [], documents: [] });
  await w(`${exec}-turn-start`, { type: "turn_start", executionId: exec, turnId: exec });
  let made = 1;
  let chars = 27;
  let i = 0;
  const body = text(g.resultChars, 9);
  while (made < g.blocks || (g.targetBytes !== undefined && bytes < g.targetBytes)) {
    const cid = i === 7 && g.bigJson ? "big-json" : `c${i}`;
    const args = { path: `/work/large/file-${i}.txt` };
    const content = cid === "big-json" ? json256k() : body;
    await w(`${cid}-call`, { type: "tool_call", toolCallId: cid, toolName: "read_file", args, status: "completed", kind: "read", executionId: exec });
    await w(`${cid}-result`, { type: "tool_result", toolCallId: cid, content, success: true, executionId: exec });
    made += 2;
    chars += JSON.stringify(args).length + content.length;
    if (i % 500 === 0) await w(`ctx-${i}`, { type: "session_metadata", key: "contextUsage", value: { usagePercentage: Math.min(94.9, 5 + (90 * made) / g.blocks) } });
    i++;
  }
  await w("ctx-final", { type: "session_metadata", key: "contextUsage", value: { usagePercentage: 95 } });
  await w(`${exec}-usage`, {
    type: "usage_summary",
    executionId: exec,
    status: "success",
    elapsedTime: 600000,
    requestIds: ["r1"],
    promptTurnSummaries: [{ unit: "credit", usage: 12.5 }],
    contextBreakdown: breakdown({ sizeTokens: 1_000_000, usagePercentage: 95, kiroInstructions: 3000, toolSpecs: 40000, mcpTools: 0, skillsIndex: [10000, 5], steering: 0, skills: 0, memory: [0, 0, 0], workspace: [0, 0, 0, 0], attachedFiles: 0, history: [27, 0, 0, 0, 0], toolIO: [Math.round(chars * 0.05), Math.round(chars * 0.95)], other: 0 }),
  });
  await new Promise<void>((r) => out.end(r));
  return made;
}

export async function generateLarge(home: string): Promise<void> {
  rmSync(home, { recursive: true, force: true });
  await writeSession(home, LARGE.k10, { blocks: 10_000, bigJson: true, resultChars: 400 });
  await writeSession(home, LARGE.k50, { blocks: 50_000, bigJson: false, resultChars: 200 });
  await writeSession(home, LARGE.mb50, { blocks: 2, bigJson: false, resultChars: 20_000, targetBytes: 50 * 1024 * 1024 });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const home = resolve(process.argv[2] ?? join(root, "tmp", "f10-large"));
  await generateLarge(home);
  console.log(`wrote f10-large to ${home}`);
}
