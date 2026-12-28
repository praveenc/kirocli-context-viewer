import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decodeLine, keyShape, textOf, ser } from "../../src/core/adapter/kiro3.js";
import { normModel, decodeSessionJson } from "../../src/core/adapter/session.js";
import { resultStatus } from "../../src/core/ledger/derive.js";
import { frameAll } from "../../src/core/ledger/load.js";
import { fixtureDir } from "../helpers/live-writer.js";

const pos = (line = 0, offset = 0, length = 0) => ({ line, offset, length });
const env = (payload: unknown) => JSON.stringify({ id: "x", timestamp: "2026-11-01T00:00:00.000Z", payload });

describe("adapter", () => {
  it("AC-05 a malformed line yields a counted malformed result, not a throw", () => {
    expect(decodeLine('{"id":"a","payload":{"type":"user","content":"cut', pos())).toEqual({ ok: false, reason: "malformed" });
    expect(decodeLine("[1,2,3]", pos())).toEqual({ ok: false, reason: "malformed" });
    expect(decodeLine("", pos())).toEqual({ ok: false, reason: "malformed" });
  });

  it("AC-05 an unknown event type yields a visible unknown event with its size", () => {
    const d = decodeLine(env({ type: "brand_new_event", data: { a: 1 } }), pos(3, 120, 80));
    expect(d.ok).toBe(true);
    if (!d.ok) return;
    expect(d.event.kind).toBe("unknown");
    if (d.event.kind !== "unknown") return;
    expect(d.event.eventType).toBe("brand_new_event");
    expect(d.event.chars).toBe(JSON.stringify({ type: "brand_new_event", data: { a: 1 } }).length);
    expect(d.event.pos).toMatchObject({ line: 3, offset: 120, length: 80, envId: "x" });
  });

  it("AC-05 a missing required field is counted and the event still decodes", () => {
    const d = decodeLine(env({ type: "tool_call", toolCallId: "t1", args: {} }), pos());
    expect(d.ok && d.event.kind === "tool_call" && d.event.toolName).toBe("");
    expect(d.ok && d.event.missing).toEqual(["tool_call.toolName"]);
    const e = decodeLine(JSON.stringify({ id: "only" }), pos());
    expect(e.ok && e.event.kind === "unknown" && e.event.eventType).toBe("(none)");
    expect(e.ok && e.event.missing).toEqual(["envelope.payload.type"]);
  });

  it("AC-05 every line of the drift fixture decodes or is counted, and the partial last line waits", () => {
    const buf = readFileSync(join(fixtureDir("f07-drift"), "messages.jsonl"));
    const lines = frameAll(buf);
    const results = lines.map((l) => decodeLine(l.bytes, pos(l.line, l.offset, l.length)));
    expect(results.filter((r) => !r.ok)).toHaveLength(1);
    expect(lines.at(-1)!.offset + lines.at(-1)!.length + 1).toBeLessThan(buf.length);
  });

  it("AC-05 image byte arrays are stripped before parsing", () => {
    const line = env({ type: "user", content: "see", images: [{ kind: "bytes", data: [1, 2, 3, 4] }] }).replace(/"kind":"bytes","data":\[1,2,3,4\]/, '"kind":"bytes","data":[1,2,3,4]');
    const d = decodeLine(line, pos());
    expect(d.ok && d.event.kind === "user" && d.event.images).toBe(1);
  });

  it("AC-06 text, serialization and model names follow the contract", () => {
    expect(textOf([{ text: "a" }, "b", { text: "" }, 3])).toBe("a\nb");
    expect(ser({ a: 1, _meta: { x: 1 } })).toBe('{"a":1}');
    expect(normModel("qdev::Claude Opus 5-5")).toBe("claude-opus-5.5");
    expect(normModel("Claude Sonnet 5.5")).toBe("claude-sonnet-5.5");
    expect(decodeSessionJson({ modelId: "claude-opus-5.5", agentMode: "a", workspacePaths: ["/w"] })).toMatchObject({ model: "claude-opus-5.5", agent: "a", workspace: "/w" });
  });

  it("AC-06 tool results report soft failures, exit codes and spill names", () => {
    const d = decodeLine(env({ type: "tool_result", toolCallId: "t", content: '{"content":[],"isError":true}' }), pos());
    expect(d.ok && d.event.kind === "tool_result" && d.event.softFailure).toBe("MCP error");
    const e = decodeLine(env({ type: "tool_result", toolCallId: "t", content: "x\nExit Code: 0\nExit Code: 2\nsaved to tool-outputs/a-b.txt" }), pos());
    expect(e.ok && e.event.kind === "tool_result" && [e.event.exitCode, e.event.spillName]).toEqual([2, "a-b.txt"]);
  });

  it("AC-06 a JSON body that reports an error is a soft failure, with its text as the reason (D-146)", () => {
    const soft = (content: unknown): string | undefined => {
      const d = decodeLine(env({ type: "tool_result", toolCallId: "t", success: true, content }), pos());
      if (!d.ok || d.event.kind !== "tool_result") throw new Error("not a tool result");
      expect(resultStatus("pending", d.event).status).toBe(d.event.softFailure ? "failed" : "ok");
      return d.event.softFailure;
    };
    expect(soft({ items: [], status: "error", error: "Unknown argument: q\nUse query.", ref: "r-1" })).toBe("Unknown argument: q");
    expect(soft('{"status":"failed","error":"","message":"No access"}')).toBe("No access");
    expect(soft({ status: "error", error: "bad key AKIAIOSFODNN7EXAMPLE" })).not.toContain("AKIAIOSFODNN7EXAMPLE");
    // A status in a record, a status with no text, and text that is not JSON are not failures.
    for (const ok of [{ status: "complete", items: [] }, { items: [{ status: "error", error: "x" }] }, { status: "error" }, { status: "error", error: { code: 1 } }, 'build log\n{"status": "error", "error": "x"}']) {
      expect(soft(ok), JSON.stringify(ok)).toBeUndefined();
    }
  });

  it("AC-05 keyShape reports key names and types only", () => {
    const s = keyShape(env({ type: "user", content: "secret text", n: 1, list: [], o: null }));
    expect(s).toEqual({ type: "user", keys: { type: "string", content: "string", n: "number", list: "array", o: "null" } });
    expect(JSON.stringify(s)).not.toContain("secret text");
  });
});
