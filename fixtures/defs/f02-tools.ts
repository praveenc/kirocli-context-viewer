import { Clock, Trace, agentPromptFor, breakdown, doc, sessionContext, sessionJson, text, type FixtureDef } from "./lib.js";

// Tool outcomes: pass, soft MCP failure, skill load, tool_load, direct MCP name, spill file,
// user rejection with an approval wait, policy denial, shell failure, a call with no result.
// Turn 2 has no breakdown, so its blocks stay estimated and rescale to each percentage.
const sid = "sess_02000000-0000-4000-8000-000000000002";
const clock = new Clock("2026-11-03T14:00:00.000Z");
const t = new Trace(clock, { agent: "demo-builder", model: "claude-opus-5.5" });

const note = sessionContext("Claude Opus 5.5");
const conventions = doc("file:///home/dev/.kiro/steering/conventions.md", "conventions.md", "global", text(600, 21));
const playbook = { name: "playbook.md", uri: "file:///home/dev/.kiro/agents/demo-builder/playbook.md", chars: 2400 };
const spill = "mcp_docs_server_fetch_page-t5.txt";
const spillBody = text(41000, 22);
const inline = `${spillBody.slice(0, 1200)}\n--- 38,600 chars omitted ---\n${spillBody.slice(-1200)}\n\nThe full output was saved to tool-outputs/${spill}`;

t.agentNote(note)
  .user("List the files, load the release notes skill and check the build docs.", { tag: "prompt_1" })
  .turnStart("e0200000-0000-4000-8000-000000000001", "prompt_1")
  .steering([conventions])
  .assistant("Reasoning", text(200, 23))
  .call("t1", "execute_bash", { command: "ls -la", description: "List the files" }, { kind: "execute" })
  .result("t1", "total 8\ndrwxr-xr-x  4 dev dev 128 Nov  3 14:00 .\n-rw-r--r--  1 dev dev 512 Nov  3 13:58 README.md\n\nExit Code: 0", { durationMs: 40 })
  .usage(3.1)
  .call("t2", "disclose_context", { name: "release-notes" }, {
    title: "Loaded skill: release-notes",
    disclosedContext: { type: "skill", displayName: "release-notes", uri: "file:///home/dev/.kiro/skills/release-notes/SKILL.md" },
  })
  .result("t2", `# Release notes\n\n${text(1780, 24)}`)
  .call("t3", "tool_call", { tool_id: "docs-server::search_docs", arguments: { query: "build flags" } }, { serverName: "docs-server", title: "docs-server::search_docs" })
  .result("t3", JSON.stringify({ content: [{ type: "text", text: "The search index is offline." }], isError: true }))
  .usage(3.4)
  .call("t4", "tool_load", { tool_ids: ["docs-server::fetch_page"] })
  .result("t4", `{"name":"fetch_page","description":"${text(860, 25)}"}`)
  .call("t5", "mcp_docs_server_fetch_page", { url: "https://docs.example.test/build" }, { serverName: "docs-server", title: "@docs-server/fetch_page", kind: "fetch" })
  .result("t5", inline, { durationMs: 900 })
  .usage(3.9)
  .assistant("Say", `The build docs list three flags. ${text(400, 26)} 🚀`)
  .usage(4.0)
  .credits(0.8, 0, 0.05)
  .summary({
    credits: [0.85],
    requests: 4,
    elapsedMs: 18000,
    breakdown: breakdown({
      sizeTokens: 1_000_000,
      usagePercentage: 4.0,
      kiroInstructions: 5000,
      toolSpecs: 52000,
      mcpTools: 12000,
      skillsIndex: [16000, 9],
      steering: 3150,
      skills: 1800,
      memory: [0, 0, 0],
      workspace: [300, 0, 0, 0],
      attachedFiles: 0,
      history: [70, 450, 200, 0, 0],
      toolIO: [400, 3500],
      other: 50,
      modelCalls: 4,
    }),
  })
  .turnEnd("end_turn")
  .sessionStart({
    content: agentPromptFor(4998, [playbook], 0, 0, note, 27),
    agentType: "demo-builder",
    steeringDocuments: [conventions],
    steeringFiles: [playbook],
    learningsChars: 0,
    knowledgeChars: 0,
  })
  .user("Push the release branch and run the build.", { tag: "prompt_2" })
  .turnStart("e0200000-0000-4000-8000-000000000002", "prompt_2")
  .pending("t6", "git push origin release")
  .call("t6", "execute_bash", { command: "git push origin release", description: "Push the branch" }, { kind: "execute", status: "denied" })
  .resolved("t6", "reject", 3000)
  .result("t6", "Output:\nThe user rejected this tool call.\n\nExit Code: -1", { success: false })
  .call("t7", "execute_bash", { command: "rm -rf build" }, {
    kind: "execute",
    status: "denied",
    policyDenial: { capability: "shell", effect: "deny", matchedRule: { capability: "shell", match: ["rm *"], effect: "deny" }, source: "agent-profile" },
  })
  .result("t7", 'Blocked by a permission rule (deny shell matching "rm *"); the user did not reject it.', { success: false })
  .usage(4.3)
  .call("t8", "execute_bash", { command: "npm run build" }, { kind: "execute" })
  .result("t8", "Output:\nsrc/index.ts(4,1): error TS2304: Cannot find name 'flag'.\n\nExit Code: 2", { success: false })
  .call("t9", "read_file", { path: "/work/demo/README.md" }, { kind: "read" })
  .assistant("Say", `The push was rejected and the build failed. ${text(220, 28)}`)
  .usage(4.6)
  .credits(1.3, 0, 0.07)
  .summary({ credits: [], requests: 3, elapsedMs: 9000, status: "failed" })
  .turnEnd("end_turn");

export const f02: FixtureDef = {
  name: "f02-tools",
  workspaceHash: "0a02000000000002",
  sessionId: sid,
  sessionJson: sessionJson({
    id: sid,
    title: "Fixture: tool outcomes",
    agent: "demo-builder",
    model: "claude-opus-5.5",
    effort: "high",
    workspace: "/work/demo",
    createdAt: "2026-11-03T14:00:00.000Z",
    lastModifiedAt: clock.now(),
  }),
  lines: t.lines,
  toolOutputs: { [spill]: spillBody },
  notes: "Turn 1: ok shell call, skill load, MCP dispatcher call with isError, tool_load, direct mcp_ call whose result names a spill file, breakdown. The R-4 formula is 2 characters below the reported kiroInstructions. Turn 2 has no breakdown and empty turn credits: user rejection after a 3,000 ms approval wait, policy denial, shell exit 2, and a read_file call with no result.",
};
