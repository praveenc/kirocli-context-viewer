import { Clock, Trace, agentPromptFor, breakdown, doc, sessionContext, sessionJson, text, type FixtureDef } from "./lib.js";

// One turn, one breakdown, session_start composition. The R-4 formula is exact here.
const sid = "sess_01000000-0000-4000-8000-000000000001";
const clock = new Clock("2026-11-02T09:00:00.000Z");
const t = new Trace(clock, { agent: "demo-helper", model: "claude-opus-5.5" });

const note = sessionContext("Claude Opus 5.5");
const style = doc("file:///home/dev/.kiro/steering/style.md", "style.md", "global", text(400, 11));
const repo = doc("file:///work/demo/.kiro/steering/repo.md", "repo.md", "workspace", text(250, 12));
const guide = { name: "guide.md", uri: "file:///home/dev/.kiro/agents/demo-helper/guide.md", chars: 1500 };

t.agentNote(note)
  .user("Explain what fills the context window.", { tag: "prompt_1" })
  .turnStart("e0100000-0000-4000-8000-000000000001", "prompt_1")
  .steering([style, repo])
  .assistant("Reasoning", text(120, 13))
  .usage(2.85)
  .assistant("Say", `Steering → ${text(288, 14)}`)
  .usage(2.9)
  .credits(0.42, 0, 0.03)
  .summary({
    credits: [0.45],
    requests: 2,
    elapsedMs: 5200,
    breakdown: breakdown({
      sizeTokens: 1_000_000,
      usagePercentage: 2.9,
      kiroInstructions: 3000,
      toolSpecs: 40000,
      mcpTools: 8000,
      skillsIndex: [20000, 12],
      steering: 2570,
      skills: 0,
      memory: [100, 0, 100],
      workspace: [200, 1000, 0, 0],
      attachedFiles: 0,
      history: [40, 300, 120, 60, 0],
      toolIO: [0, 0],
      other: 30,
      modelCalls: 2,
    }),
  })
  .turnEnd("end_turn")
  .sessionStart({
    content: agentPromptFor(3000, [guide], 100, 0, note),
    agentType: "demo-helper",
    steeringDocuments: [style, repo],
    steeringFiles: [guide],
    learningsChars: 100,
    knowledgeChars: 0,
  });

export const f01: FixtureDef = {
  name: "f01-single-turn",
  workspaceHash: "0a01000000000001",
  sessionId: sid,
  sessionJson: sessionJson({
    id: sid,
    title: "Fixture: one turn",
    agent: "demo-helper",
    model: "claude-opus-5.5",
    effort: "medium",
    workspace: "/work/demo",
    createdAt: "2026-11-02T09:00:00.000Z",
    lastModifiedAt: clock.now(),
  }),
  lines: t.lines,
  notes: "One turn. Two steering documents, one agent file resource, a breakdown with every always-on category, then session_start. The R-4 formula gives exactly the reported kiroInstructions value. The reply holds a non-ASCII arrow, so byte offsets and character counts differ.",
};
