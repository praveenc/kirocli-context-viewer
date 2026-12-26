// A session with everything the dashboard points at: failures, repeated reads, a long test output,
// hooks, an MCP server, a skill, a steering file that loads later, and blocked and cancelled calls.
// Built in a temporary home, because the committed fixtures are locked. Every value is invented.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Clock, Trace, agentPromptFor, breakdown, doc, sessionContext, sessionJson, type BreakdownInput, type Json } from "../../fixtures/defs/lib.js";

export const SAMPLE_ID = "sess_5a000000-0000-4000-8000-00000000005a";
/** A first turn that has not ended: usage figures, but no breakdown and no startup split yet. */
export const FIRST_TURN_ID = "sess_5a000000-0000-4000-8000-0000000000f1";
export const SAMPLE_SECRET = "hunter2-not-a-real-password";

const WINDOW = 200_000;
const RATIO = 2.6;

const appTsx = [
  "import { useEffect, useState } from 'react';",
  "export function App() {",
  "  const [theme, setTheme] = useState('system');",
  ...Array.from({ length: 96 }, (_, i) => `  const option${i} = useOption('opt-${i}');`),
  "  return <main />;",
  "}",
].join("\n");

const testOutput = [
  "> app@0.4.0 test",
  "> vitest run --reporter=verbose",
  "",
  ...Array.from({ length: 40 }, (_, i) => ` ✓ src/App.test.tsx > case ${i} ${i % 9}ms`),
  ...Array.from({ length: 900 }, (_, i) => `stdout | src/ThemeToggle.test.tsx > toggles the theme\n{ theme: 'dark', render: ${i} }`),
  ` db password=${SAMPLE_SECRET}`,
  " FAIL src/Header.test.tsx > matches the snapshot",
  " Test Files  1 failed | 11 passed (12)",
  "      Tests  1 failed | 63 passed (64)",
].join("\n");

const standards = "# Coding standards\n\n- TypeScript strict mode **everywhere**.\n- No default exports.\n\n## Styling\n\n1. Use CSS custom properties.\n2. No inline styles.\n\n```css\n:root { --gap: 8px; }\n```\n";
const testing = "---\ninclusion: fileMatch\n---\n# Testing\n\n- Query by role, not by test id.\n- Do not leave `console.log` in tests.\n";
const skillBody = `# frontend-design\n\nGuidance for intentional visual design.\n\n## Steps\n\n${Array.from({ length: 60 }, (_, i) => `- Step ${i}: pick one direction and commit to it.`).join("\n")}\n`;

const note = sessionContext("Claude Sonnet 5.5");

/** Adds up what the session wrote, so each breakdown agrees with the blocks before it. */
class Totals {
  history = [0, 0, 0] as [number, number, number];
  io = [0, 0] as [number, number];
  skills = 0;
  steering = 0;
}

const FIXED = { kiroInstructions: 10_000, toolSpecs: 18_000, mcpTools: 14_000, skillsIndex: 2400, agentsIndex: 1200, workspace: 300, other: 0 };

class Session {
  readonly t: Trace;
  private readonly sum = new Totals();
  private turns = 0;
  private calls = 0;
  private spent = 0;

  constructor(readonly clock: Clock) {
    this.t = new Trace(clock, { agent: "vibe", model: "claude-sonnet-5.5" });
    this.t.agentNote(note);
  }

  private chars(): number {
    const s = this.sum;
    return Object.values(FIXED).reduce((a, b) => a + b, 0) + 900 + s.steering + s.skills + s.history.reduce((a, b) => a + b, 0) + s.io[0] + s.io[1];
  }

  private pct(): number {
    return Math.round((this.chars() / RATIO / WINDOW) * 1e5) / 1e3;
  }

  /** Kiro CLI writes the credit split, then the usage figure, at the end of each request. */
  request(): this {
    this.spent += 0.05;
    this.t.credits(Math.round(this.spent * 1000) / 1000, 0, 0.01).usage(this.pct());
    return this;
  }

  prompt(text: string): this {
    this.turns += 1;
    const id = `e5a00000-0000-4000-8000-${String(this.turns).padStart(12, "0")}`;
    this.sum.history[0] += text.length;
    this.t.user(text, { tag: `prompt_${this.turns}` }).turnStart(id, `prompt_${this.turns}`);
    return this;
  }

  think(text: string): this {
    this.sum.history[2] += text.length;
    this.t.assistant("Reasoning", text);
    return this;
  }

  say(text: string): this {
    this.sum.history[1] += text.length;
    this.t.assistant("Say", text);
    return this.request();
  }

  steer(name: string, content: string): this {
    this.sum.steering += content.length;
    this.t.steering([doc(`file:///work/app/.kiro/steering/${name}`, name, "workspace", content)]);
    return this;
  }

  hook(name: string): this {
    this.t.hook(name);
    return this;
  }

  call(tool: string, args: Record<string, Json>, result: string, o: { ok?: boolean; status?: string; server?: string; skill?: string; noResult?: boolean } = {}): this {
    const id = `t${++this.calls}`;
    this.sum.io[0] += JSON.stringify(args).length;
    const opts: Parameters<Trace["call"]>[3] = {};
    if (o.status) opts.status = o.status;
    if (o.server) opts.serverName = o.server;
    if (o.skill) opts.disclosedContext = { type: "skill", displayName: o.skill, uri: `file:///skills/${o.skill}/SKILL.md` };
    this.t.call(id, tool, args, opts);
    if (o.skill) this.sum.skills += result.length;
    else this.sum.io[1] += result.length;
    this.t.result(id, result, { success: o.ok ?? true });
    return this;
  }

  search(q: string): this {
    return this.call("tool_call", { tool_id: "tool::remote_web_search", arguments: { query: q } }, "The tool remote_web_search has not been loaded yet. Load it first.", { ok: false });
  }

  end(): this {
    const s = this.sum;
    const b: BreakdownInput = {
      sizeTokens: WINDOW,
      usagePercentage: this.pct(),
      kiroInstructions: FIXED.kiroInstructions,
      toolSpecs: FIXED.toolSpecs,
      mcpTools: FIXED.mcpTools,
      agentsIndex: [FIXED.agentsIndex, 3],
      skillsIndex: [FIXED.skillsIndex, 4],
      // 900 characters more than the files on disk hold: this part stays unattributed.
      steering: s.steering + 900,
      skills: s.skills,
      memory: [0, 0, 0],
      workspace: [FIXED.workspace, 0, 0, 0],
      attachedFiles: 0,
      history: [...s.history, 0, 0],
      toolIO: s.io,
      other: 0,
    };
    this.t.summary({ credits: [0.1], requests: 1, elapsedMs: 4000, breakdown: breakdown(b) }).turnEnd();
    if (this.turns === 1) {
      this.t.sessionStart({
        content: agentPromptFor(FIXED.kiroInstructions, [], 0, 0, note, 5),
        agentType: "vibe",
        steeringDocuments: [doc("file:///home/dev/.kiro/steering/coding-standards.md", "coding-standards.md", "global", standards)],
        steeringFiles: [],
        learningsChars: 0,
        knowledgeChars: 0,
      });
    }
    return this;
  }
}

function write(home: string, id: string, title: string, s: Session): void {
  const dir = join(home, "sessions", "0a5a00000000005a", id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "session.json"), JSON.stringify(sessionJson({ id, title, agent: "vibe", model: "claude-sonnet-5.5", effort: "medium", workspace: "/work/app", createdAt: "2026-11-20T09:00:00.000Z", lastModifiedAt: s.clock.now(), windowTokens: WINDOW })));
  writeFileSync(join(dir, "messages.jsonl"), s.t.lines.map((l) => ("raw" in l ? l.raw : JSON.stringify(l))).join("\n") + "\n");
}

/** Write the two sample sessions into a kiro home. */
export function writeSampleSessions(home: string): void {
  const read = (s: Session) => s.call("fs_read", { path: "src/App.tsx" }, appTsx);
  const s = new Session(new Clock("2026-11-20T09:00:00.000Z"));
  s.prompt("Add a dark mode toggle to the settings page.").steer("tech.md", "# Tech stack\n\n- React 19, Vite, TypeScript\n");
  read(s.think("I should read App.tsx first.").request()).request().say("I found no theme handling yet.").end();
  s.prompt("Check how other apps do it.").search("prefers-color-scheme toggle").search("css color-scheme").search("dark mode best practice").request().say("Web search is failing.").end();
  s.prompt("Try the docs server.").call("tool_load", { tool_ids: ["docs-server::search_docs"] }, JSON.stringify({ name: "search_docs", description: "Search the product documentation. ".repeat(30) })).request();
  s.call("tool_call", { tool_id: "docs-server::search_docs", arguments: { query: "color scheme" } }, JSON.stringify({ results: [{ title: "Accessible color contrast", url: "https://docs.example.test/contrast" }] }), { server: "docs-server" }).request().say("Keep text contrast at 4.5 to 1.").end();
  s.prompt("Make it look nicer.").call("disclose_context", { name: "frontend-design" }, skillBody, { skill: "frontend-design" }).request();
  s.call("fs_write", { path: "src/styles.css", command: "create" }, "Wrote src/styles.css.").hook("eslint-PostToolUse").request().say("Done.").end();
  read(s.prompt("Wire it up.")).request();
  s.call("fs_write", { path: "src/App.tsx", command: "create" }, "Wrote src/App.tsx.").hook("eslint-PostToolUse").request().say("The toggle works.").end();
  s.prompt("Clear the build cache.").call("execute_bash", { command: "rm -rf build" }, 'Blocked by a permission rule (deny shell matching "rm *").', { ok: false, status: "denied" }).request().say("I could not clear it.").end();
  s.prompt("Add tests.").request().steer("testing.md", testing);
  read(s).request().say("I added tests.").end();
  s.prompt("Run the full test suite.").call("execute_bash", { command: "npm test -- --verbose" }, testOutput).request().think("One snapshot is out of date.").say("63 of 64 tests pass.").end();
  s.prompt("Take a screenshot.").call("tool_call", { tool_id: "docs-server::open_page", arguments: { url: "http://localhost:5173" } }, "The call was cancelled before it was approved.", { ok: false, server: "docs-server" }).request().say("You cancelled it.").end();
  write(home, SAMPLE_ID, "Dark mode toggle for settings", s);

  const f = new Session(new Clock("2026-11-21T09:00:00.000Z"));
  f.prompt("Find dashboard design patterns for context windows.").think("I will search the web.").request().search("context window dashboard").search("token usage dashboard").request();
  f.search("llm observability ui").request().call("load_resource", { id: "tool::remote_web_search" }, JSON.stringify({ name: "remote_web_search", description: "Search the web. ".repeat(120) })).request();
  write(home, FIRST_TURN_ID, "Context window dashboard", f);
}
