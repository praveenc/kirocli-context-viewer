import { Clock, Trace, agentPromptFor, breakdown, sessionContext, sessionJson, text, type FixtureDef } from "./lib.js";

// Compaction: two turns fill a 200,000-token window to 80.5 percent. Turn 3 starts,
// a summarization tombstone evicts turns 1 and 2, a Summary line follows, then the
// placeholder value 20, then real values and a compacted breakdown.
const sid = "sess_04000000-0000-4000-8000-000000000004";
const clock = new Clock("2026-11-05T11:00:00.000Z");
const t = new Trace(clock, { agent: "demo-helper", model: "claude-opus-5.5" });
const note = sessionContext("Claude Opus 5.5");

const alwaysOn = {
  sizeTokens: 200_000,
  kiroInstructions: 3000,
  toolSpecs: 30000,
  mcpTools: 0,
  skillsIndex: [6000, 4] as [number, number],
  steering: 0,
  skills: 0,
  memory: [0, 0, 0] as [number, number, number],
  workspace: [200, 0, 0, 0] as [number, number, number, number],
  attachedFiles: 0,
  other: 0,
};

t.agentNote(note)
  .user("Read the three logs and summarize the errors.", { tag: "prompt_1" })
  .turnStart("e0400000-0000-4000-8000-000000000001", "prompt_1")
  .call("t1", "read_file", { path: "/work/demo/logs/a.log" }, { kind: "read" })
  .result("t1", text(150000, 41))
  .usage(38.0)
  .assistant("Say", text(500, 42))
  .usage(38.4)
  .credits(1.1, 0, 0.02)
  .summary({
    credits: [1.12],
    requests: 2,
    elapsedMs: 12000,
    breakdown: breakdown({ ...alwaysOn, usagePercentage: 38.4, history: [45, 500, 0, 0, 0], toolIO: [40, 150000] }),
  })
  .turnEnd("end_turn")
  .sessionStart({ content: agentPromptFor(3000, [], 0, 0, note, 43), agentType: "demo-helper", steeringDocuments: [], steeringFiles: [], learningsChars: 0, knowledgeChars: 0 })
  .user("Now read b.log.", { tag: "prompt_2" })
  .turnStart("e0400000-0000-4000-8000-000000000002", "prompt_2")
  .call("t2", "read_file", { path: "/work/demo/logs/b.log" }, { kind: "read" })
  .result("t2", text(160000, 44))
  .usage(79.9)
  .assistant("Say", text(400, 45))
  .usage(80.5)
  .credits(2.4, 0, 0.04)
  .summary({
    credits: [1.3],
    requests: 2,
    elapsedMs: 14000,
    breakdown: breakdown({ ...alwaysOn, usagePercentage: 80.5, history: [60, 900, 0, 0, 0], toolIO: [80, 310000] }),
  })
  .turnEnd("end_turn")
  .user("Summarize both logs in five lines.", { tag: "prompt_3" });
const turn3Prompt = t.lastId();
t.turnStart("e0400000-0000-4000-8000-000000000003", "prompt_3")
  .tombstone("summarization", turn3Prompt, {
    truncatedAt: clock.now(),
    truncatedMessageCount: 10,
    compaction: { trigger: "auto", tokensBefore: 161000, decidedBy: "threshold" },
  })
  .assistant("Summary", `Summary of the earlier conversation. ${text(2400, 46)}`)
  .usage(20)
  .assistant("Say", text(300, 47))
  .usage(9.5)
  .credits(2.9, 0, 0.3)
  .summary({
    credits: [0.5],
    requests: 2,
    elapsedMs: 8000,
    breakdown: breakdown({ ...alwaysOn, usagePercentage: 9.6, history: [34, 300, 0, 0, 2437], toolIO: [0, 0], compacted: true }),
  })
  .turnEnd("end_turn");

export const f04: FixtureDef = {
  name: "f04-compaction",
  workspaceHash: "0a04000000000004",
  sessionId: sid,
  sessionJson: sessionJson({
    id: sid,
    title: "Fixture: compaction",
    agent: "demo-helper",
    model: "claude-opus-5.5",
    effort: "medium",
    workspace: "/work/demo",
    createdAt: "2026-11-05T11:00:00.000Z",
    lastModifiedAt: clock.now(),
    windowTokens: 200_000,
  }),
  lines: t.lines,
  notes: "A 200,000-token window. Turns 1 and 2 read large logs and reach 80.5 percent. In turn 3 a summarization tombstone names the turn 3 prompt as effectiveFromMessageId, a Summary line follows, then the placeholder 20, then 9.5 and a compacted breakdown at 9.6.",
};
