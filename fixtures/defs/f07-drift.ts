import { Clock, Trace, sessionContext, sessionJson, text, type FixtureDef } from "./lib.js";

// Store drift: an unknown event type, a malformed line, missing required fields,
// an envelope with no payload, and a partial last line with no newline.
const sid = "sess_07000000-0000-4000-8000-000000000007";
const clock = new Clock("2026-11-08T12:00:00.000Z");
const t = new Trace(clock, { agent: "demo-helper", model: "claude-opus-5.5" });

t.agentNote(sessionContext("Claude Opus 5.5"))
  .user("Run the probe.", { tag: "prompt_1" })
  .turnStart("e0700000-0000-4000-8000-000000000001", "prompt_1")
  .push("probe-1", { type: "context_probe", executionId: t.exec, probe: { depth: 3, label: "invented" } })
  .raw('{"id":"broken-1","timestamp":"2026-11-08T12:00:05.000Z","payload":{"type":"assistant","content":"cut')
  .push("nocontent-1", { type: "user", source: "steer", executionId: t.exec })
  .push("noname-1", { type: "tool_call", toolCallId: "t1", args: { path: "/work/demo/x" }, status: "completed", kind: "read", executionId: t.exec })
  .result("t1", text(800, 71))
  .push("nopayload-1", { note: "no type here" } as never)
  .push("probe-2", { type: "context_probe", executionId: t.exec, probe: { depth: 1, label: "again" } })
  .usage(1.4)
  .assistant("Say", text(90, 72));

// A line whose envelope lacks a payload object entirely.
t.lines.push({ raw: JSON.stringify({ id: "envelope-only", timestamp: clock.next(100) }) });

export const f07: FixtureDef = {
  name: "f07-drift",
  workspaceHash: "0a07000000000007",
  sessionId: sid,
  sessionJson: sessionJson({
    id: sid,
    title: "Fixture: store drift",
    agent: "demo-helper",
    model: "claude-opus-5.5",
    effort: "medium",
    workspace: "/work/demo",
    createdAt: "2026-11-08T12:00:00.000Z",
    lastModifiedAt: clock.now(),
  }),
  lines: t.lines,
  trailingFragment: '{"id":"partial-1","timestamp":"2026-11-08T12:00:30.000Z","payload":{"type":"assistant","operationType":"Say","content":"half a li',
  notes: "Two lines of the invented type context_probe. One line that is not valid JSON. A steer user line with no content. A tool_call with no toolName. A line whose payload has no type. An envelope with no payload. The file ends with a fragment that has no newline.",
};
