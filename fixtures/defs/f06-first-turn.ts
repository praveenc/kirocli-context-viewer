import { Clock, Trace, doc, sessionContext, sessionJson, text, type FixtureDef } from "./lib.js";

// First turn in progress: no breakdown and no session_start yet. The file ends mid-turn.
// Tests mark this session live by writing a lease with their own pid into a copy.
const sid = "sess_06000000-0000-4000-8000-000000000006";
const clock = new Clock("2026-11-07T10:00:00.000Z");
const t = new Trace(clock, { agent: "demo-helper", model: "claude-opus-5.5" });

t.agentNote(sessionContext("Claude Opus 5.5"))
  .user("Check the lint errors in src.", { tag: "prompt_1", images: 1 })
  .turnStart("e0600000-0000-4000-8000-000000000001", "prompt_1")
  .steering([doc("file:///home/dev/.kiro/steering/lint.md", "lint.md", "workspace", text(520, 61)), "file:///home/dev/.kiro/steering/extra.md"])
  .assistant("Reasoning", text(260, 62))
  .call("t1", "execute_bash", { command: "npx eslint src", description: "Run the linter" }, { kind: "execute" })
  .result("t1", `${text(2600, 63)}\n\nExit Code: 1`, { success: true })
  .usage(11.2)
  .assistant("Say", text(130, 64))
  .call("t2", "read_file", { path: "/work/demo/src/app.ts" }, { kind: "read" });

export const f06: FixtureDef = {
  name: "f06-first-turn",
  workspaceHash: "0a06000000000006",
  sessionId: sid,
  sessionJson: sessionJson({
    id: sid,
    title: "Fixture: first turn in progress",
    agent: "demo-helper",
    model: "claude-opus-5.5",
    effort: "high",
    workspace: "/work/demo",
    createdAt: "2026-11-07T10:00:00.000Z",
    lastModifiedAt: clock.now(),
  }),
  lines: t.lines,
  notes: "The first turn of a session, still running. The prompt has one image. One steering document comes with content, one only as a URI. One percentage value (11.2) arrives after the first tool result. A reply and a call with no result follow it. No usage_summary, turn_end or session_start.",
};
