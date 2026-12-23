import { Clock, Trace, agentPromptFor, breakdown, doc, sessionContext, sessionJson, text, type FixtureDef } from "./lib.js";

// Model and agent switches. Turn 1 runs demo-builder on claude-opus-5.5. Turn 2 switches the
// model to claude-sonnet-5.5. Turn 3 switches the agent to demo-reviewer; a second
// session_start replaces the steering set (one document kept, one dropped, one added).
const sid = "sess_08000000-0000-4000-8000-000000000008";
const clock = new Clock("2026-11-09T13:00:00.000Z");
const t = new Trace(clock, { agent: "demo-builder", model: "claude-opus-5.5" });

const shared = doc("file:///home/dev/.kiro/steering/shared.md", "shared.md", "global", text(300, 81));
const builderOnly = doc("file:///work/demo/.kiro/steering/builder.md", "builder.md", "workspace", text(500, 82));
const reviewerOnly = doc("file:///work/demo/.kiro/steering/reviewer.md", "reviewer.md", "workspace", text(700, 83));
const noteOpus = sessionContext("Claude Opus 5.5");
const noteSonnet = sessionContext("Claude Sonnet 5.5");

const ao = (instructions: number, steering: number, usagePercentage: number, history: [number, number, number, number, number]) =>
  breakdown({
    sizeTokens: 1_000_000,
    usagePercentage,
    kiroInstructions: instructions,
    toolSpecs: 25000,
    mcpTools: 0,
    skillsIndex: [5000, 3],
    steering,
    skills: 0,
    memory: [0, 0, 0],
    workspace: [0, 0, 0, 0],
    attachedFiles: 0,
    history,
    toolIO: [0, 0],
    other: 0,
  });

t.agentNote(noteOpus)
  .user("Draft the change.", { tag: "prompt_1" })
  .turnStart("e0800000-0000-4000-8000-000000000001", "prompt_1")
  .steering([shared, builderOnly])
  .assistant("Say", text(300, 84))
  .usage(1.3)
  .credits(0.3, 0, 0)
  .summary({ credits: [0.3], requests: 1, elapsedMs: 4000, breakdown: ao(2200, 1080, 1.3, [17, 300, 0, 0, 0]) })
  .turnEnd("end_turn")
  .sessionStart({ content: agentPromptFor(2200, [], 0, 0, noteOpus, 85), agentType: "demo-builder", steeringDocuments: [shared, builderOnly], steeringFiles: [], learningsChars: 0, knowledgeChars: 0 })
  .agentNote(noteSonnet)
  .user("Shorten it.", { tag: "prompt_2" })
  .turnStart("e0800000-0000-4000-8000-000000000002", "prompt_2")
  .assistant("Say", text(200, 86), { model: "claude-sonnet-5.5" })
  .usage(1.4)
  .credits(0.4, 0, 0)
  .summary({ credits: [0.1], requests: 1, elapsedMs: 3000, breakdown: ao(2200, 1080, 1.4, [28, 500, 0, 0, 0]) })
  .turnEnd("end_turn")
  .user("Review it.", { tag: "prompt_3" })
  .turnStart("e0800000-0000-4000-8000-000000000003", "prompt_3")
  .assistant("Say", text(250, 87), { agent: "demo-reviewer" })
  .usage(1.5)
  .credits(0.5, 0, 0)
  .summary({ credits: [0.1], requests: 1, elapsedMs: 3000, breakdown: ao(1800, 1280, 1.5, [38, 750, 0, 0, 0]) })
  .turnEnd("end_turn")
  .sessionStart({ content: agentPromptFor(1800, [], 0, 0, noteSonnet, 88), agentType: "demo-reviewer", steeringDocuments: [shared, reviewerOnly], steeringFiles: [], learningsChars: 0, knowledgeChars: 0 });

export const f08: FixtureDef = {
  name: "f08-switch",
  workspaceHash: "0a08000000000008",
  sessionId: sid,
  sessionJson: sessionJson({
    id: sid,
    title: "Fixture: model and agent switch",
    agent: "demo-reviewer",
    model: "claude-opus-5.5",
    effort: "medium",
    workspace: "/work/demo",
    createdAt: "2026-11-09T13:00:00.000Z",
    lastModifiedAt: clock.now(),
  }),
  lines: t.lines,
  notes: "Turn 2 changes reasoningModelId to claude-sonnet-5.5. Turn 3 changes agentMode to demo-reviewer. A second session_start after turn 3 lists shared.md and reviewer.md; builder.md is no longer listed.",
};
