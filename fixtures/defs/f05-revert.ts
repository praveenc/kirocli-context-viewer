import { Clock, Trace, agentPromptFor, breakdown, sessionContext, sessionJson, text, type FixtureDef } from "./lib.js";

// Checkpoint revert: turn 2 edits a file, the user reverts to the turn 2 prompt,
// and turn 3 runs again from there. The percentage does not drop at once.
const sid = "sess_05000000-0000-4000-8000-000000000005";
const clock = new Clock("2026-11-06T16:00:00.000Z");
const t = new Trace(clock, { agent: "demo-helper", model: "claude-sonnet-5.5" });
const note = sessionContext("Claude Sonnet 5.5");

const ao = {
  sizeTokens: 1_000_000,
  kiroInstructions: 2000,
  toolSpecs: 20000,
  mcpTools: 0,
  skillsIndex: [4000, 3] as [number, number],
  steering: 0,
  skills: 0,
  memory: [0, 0, 0] as [number, number, number],
  workspace: [0, 0, 0, 0] as [number, number, number, number],
  attachedFiles: 0,
  other: 0,
};

t.agentNote(note)
  .user("Add a retry to the fetch helper.", { tag: "prompt_1" })
  .turnStart("e0500000-0000-4000-8000-000000000001", "prompt_1")
  .call("t1", "read_file", { path: "/work/demo/src/fetch.ts" }, { kind: "read" })
  .result("t1", text(3000, 51))
  .usage(1.1)
  .assistant("Say", text(200, 52))
  .usage(1.2)
  .credits(0.3, 0, 0)
  .summary({ credits: [0.3], requests: 2, elapsedMs: 6000, breakdown: breakdown({ ...ao, usagePercentage: 1.2, history: [32, 200, 0, 0, 0], toolIO: [40, 3000] }) })
  .turnEnd("end_turn")
  .sessionStart({ content: agentPromptFor(2000, [], 0, 0, note, 53), agentType: "demo-helper", steeringDocuments: [], steeringFiles: [], learningsChars: 0, knowledgeChars: 0 })
  .user("Also add a timeout and rewrite the tests.", { tag: "prompt_2" });
const turn2Prompt = t.lastId();
t.turnStart("e0500000-0000-4000-8000-000000000002", "prompt_2")
  .call("t2", "write_file", { path: "/work/demo/src/fetch.ts", content: text(2500, 54) }, { kind: "edit" })
  .result("t2", "Wrote 2500 characters to /work/demo/src/fetch.ts")
  .usage(1.5)
  .assistant("Say", text(150, 55))
  .usage(1.6)
  .credits(0.6, 0, 0)
  .summary({ credits: [0.3], requests: 2, elapsedMs: 7000, breakdown: breakdown({ ...ao, usagePercentage: 1.6, history: [73, 350, 0, 0, 0], toolIO: [2640, 3050] }) })
  .turnEnd("end_turn")
  .tombstone("checkpoint_revert", turn2Prompt, { checkpoint: "a1b2c3d4", revertedTurns: 1 })
  .user("Add only a timeout.", { tag: "prompt_3" })
  .turnStart("e0500000-0000-4000-8000-000000000003", "prompt_3")
  .call("t3", "edit_file", { path: "/work/demo/src/fetch.ts", old: "fetch(url)", new: "fetch(url, { signal })" }, { kind: "edit" })
  .result("t3", "Edited /work/demo/src/fetch.ts")
  .usage(1.6)
  .assistant("Say", text(100, 56))
  .usage(1.3)
  .credits(0.8, 0, 0)
  .summary({ credits: [0.2], requests: 2, elapsedMs: 5000, breakdown: breakdown({ ...ao, usagePercentage: 1.3, history: [51, 300, 0, 0, 0], toolIO: [120, 3030] }) })
  .turnEnd("end_turn");

export const f05: FixtureDef = {
  name: "f05-revert",
  workspaceHash: "0a05000000000005",
  sessionId: sid,
  sessionJson: sessionJson({
    id: sid,
    title: "Fixture: checkpoint revert",
    agent: "demo-helper",
    model: "claude-sonnet-5.5",
    effort: "medium",
    workspace: "/work/demo",
    createdAt: "2026-11-06T16:00:00.000Z",
    lastModifiedAt: clock.now(),
  }),
  lines: t.lines,
  notes: "Turn 2 writes a file. A checkpoint_revert tombstone after turn 2 names the turn 2 prompt as effectiveFromMessageId, so turn 2 leaves the window. Turn 3 first reports 1.6 percent, then 1.3, then a breakdown at 1.3.",
};
