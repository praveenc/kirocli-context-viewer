import { Clock, Trace, agentPromptFor, breakdown, doc, sessionContext, sessionJson, text, type FixtureDef } from "./lib.js";

// Two sub-agent runs. One succeeds with its own model, steering, hook and tool calls.
// One fails with an error message. Delegated credits appear in creditSplit.
const sid = "sess_03000000-0000-4000-8000-000000000003";
const subA = "s0300000-0000-4000-8000-0000000000a1";
const subB = "s0300000-0000-4000-8000-0000000000b2";
const exec = "e0300000-0000-4000-8000-000000000001";
const clock = new Clock("2026-11-04T08:30:00.000Z");
const t = new Trace(clock, { agent: "demo-lead", model: "claude-opus-5.5" });

const note = sessionContext("Claude Opus 5.5");
const brief = { name: "brief.md", uri: "file:///home/dev/.kiro/agents/demo-lead/brief.md", chars: 900 };

const childClock = new Clock("2026-11-04T08:30:20.000Z");
const a = new Trace(childClock, { agent: "demo-searcher", model: "claude-sonnet-5.5", sub: subA, exec });
a.steering([doc("file:///home/dev/.kiro/steering/search.md", "search.md", "global", text(300, 31))])
  .hook("audit-PreToolUse")
  .assistant("Reasoning", text(90, 32))
  .call("c1", "grep", { pattern: "timeout", path: "/work/demo/src" }, { kind: "search" })
  .result("c1", "src/net.ts:12: const timeout = 3000;\nsrc/net.ts:40: retry(timeout)")
  .call("c2", "read_file", { path: "/work/demo/src/net.ts" }, { kind: "read" })
  .result("c2", text(1400, 33))
  .assistant("Say", `The timeout is set in net.ts. ${text(150, 34)}`);

const childClockB = new Clock("2026-11-04T08:30:40.000Z");
const b = new Trace(childClockB, { agent: "demo-checker", model: "claude-haiku-5.5", sub: subB, exec });
b.assistant("Say", "I could not open the file.").call("c3", "read_file", { path: "/work/demo/missing.ts" }, { kind: "read" });

t.agentNote(note)
  .user("Find where the network timeout is set and check the tests.", { tag: "prompt_1" })
  .turnStart(exec, "prompt_1")
  .assistant("Reasoning", text(150, 35))
  .usage(1.9)
  .subStart(subA, "demo-searcher", `Find the network timeout in /work/demo/src. ${text(200, 36)}`)
  .subStart(subB, "demo-checker", "Check the tests that cover the timeout.")
  .subComplete(subA, "success", `The timeout is 3000 ms in src/net.ts line 12. ${text(300, 37)}`)
  .subComplete(subB, "error", null, "The sub-agent stopped: file not found.")
  .usage(2.2)
  .assistant("Say", `The timeout is 3000 ms. ${text(180, 38)}`)
  .usage(2.3)
  .credits(0.5, 0.9, 0.02)
  .summary({
    credits: [1.42],
    requests: 3,
    elapsedMs: 30000,
    breakdown: breakdown({
      sizeTokens: 1_000_000,
      usagePercentage: 2.3,
      kiroInstructions: 2500,
      toolSpecs: 30000,
      mcpTools: 0,
      agentsIndex: [1800, 2],
      skillsIndex: [10000, 6],
      steering: 1040,
      skills: 0,
      memory: [0, 0, 0],
      workspace: [250, 0, 0, 0],
      attachedFiles: 0,
      history: [60, 210, 150, 0, 0],
      toolIO: [300, 400],
      other: 20,
      modelCalls: 3,
    }),
  })
  .turnEnd("end_turn")
  .sessionStart({
    content: agentPromptFor(2500, [brief], 0, 0, note, 39),
    agentType: "demo-lead",
    steeringDocuments: [],
    steeringFiles: [brief],
    learningsChars: 0,
    knowledgeChars: 0,
  });

export const f03: FixtureDef = {
  name: "f03-subagent",
  workspaceHash: "0a03000000000003",
  sessionId: sid,
  sessionJson: sessionJson({
    id: sid,
    title: "Fixture: sub-agents",
    agent: "demo-lead",
    model: "claude-opus-5.5",
    effort: "high",
    workspace: "/work/demo",
    createdAt: "2026-11-04T08:30:00.000Z",
    lastModifiedAt: clock.now(),
  }),
  lines: t.lines,
  children: { [subA]: a.lines, [subB]: b.lines },
  notes: "Two sub-agent runs in one turn. demo-searcher succeeds on claude-sonnet-5.5 with a steering document, a hook and two tool calls. demo-checker fails with errorMessage; its child file has a reply and a call with no result. creditSplit.delegated is 0.9. The parent has an agents index of 2.",
};
