// The built-in block-type manifest (spec section 6.2). Users extend it with
// ~/.config/kirocli-context-viewer/block-types.json, merged by id.
//
// Match keys. `event` is one of: user, assistant, tool_call, tool_result, sub_agent_start,
// sub_agent_complete, hook, steering_doc, unknown. `where` compares flat fields of the event view:
//   user:          synthetic (boolean), images (number)
//   assistant:     op ("Reasoning" | "Say" | "Summary")
//   tool_call:     tool, toolName, server
//   tool_result:   tool, toolName, server, skillLoad (boolean), success (boolean)
//   sub_agent_*:   agent
//   hook:          name
//   steering_doc:  scope ("global" | "workspace")
//   unknown:       eventType
// Types without `match` are made by the ledger from breakdowns and session_start.
import type { Manifest } from "../types.js";

export const BUILTIN_MANIFEST: Manifest = {
  schema: 1,
  types: [
    // Always-on
    { id: "system.instructions", group: "always-on", category: "kiroInstructions", label: "System instructions", icon: "cpu", color: "#4f46e5" },
    { id: "tools.builtin_specs", group: "always-on", category: "toolSpecs", label: "Built-in tool schemas", icon: "wrench", color: "#0e7490" },
    { id: "tools.mcp_specs", group: "always-on", category: "mcpTools", label: "MCP tool schemas", icon: "plug", color: "#0891b2" },
    { id: "index.skills", group: "always-on", category: "skillsIndex", label: "Skill index", icon: "list", color: "#7c3aed" },
    { id: "index.agents", group: "always-on", category: "agentsIndex", label: "Agent index", icon: "users", color: "#9333ea" },
    { id: "index.powers", group: "always-on", category: "powersIndex", label: "Powers index", icon: "zap", color: "#a21caf" },
    { id: "steering.global", group: "always-on", category: "steering", label: "Global steering", icon: "compass", color: "#b45309", match: { event: "steering_doc", where: { scope: "global" } } },
    { id: "steering.workspace", group: "always-on", category: "steering", label: "Workspace steering", icon: "folder", color: "#c2410c", match: { event: "steering_doc", where: { scope: "workspace" } } },
    { id: "resource.agent_file", group: "always-on", category: "steering", label: "Agent file resource", icon: "file", color: "#a16207" },
    { id: "memory", group: "always-on", category: "memory", label: "Memory", icon: "brain", color: "#be185d" },
    { id: "workspace", group: "always-on", category: "workspace", label: "Workspace context", icon: "box", color: "#65a30d" },
    // On-demand
    { id: "attached_file", group: "on-demand", category: "attachedFiles", label: "Attached file", icon: "paperclip", color: "#15803d" },
    { id: "skill.body", group: "on-demand", category: "skills", label: "Skill body", icon: "book-open", color: "#6d28d9", match: { event: "tool_result", where: { skillLoad: true } } },
    { id: "tools.loaded_specs", group: "on-demand", category: "toolIO", aspect: "Tool schemas", label: "Loaded tool schemas", icon: "download", color: "#0f766e", match: { event: "tool_result", where: { toolName: "tool_load" } } },
    // Conversation
    { id: "user.synthetic", group: "conversation", category: "history", label: "Synthetic user message", icon: "message-dashed", color: "#64748b", match: { event: "user", where: { synthetic: true } } },
    { id: "user.prompt", group: "conversation", category: "history", label: "User prompt", icon: "user", color: "#2563eb", match: { event: "user" } },
    { id: "assistant.reasoning", group: "conversation", category: "history", label: "Reasoning", icon: "lightbulb", color: "#d97706", match: { event: "assistant", where: { op: "Reasoning" } } },
    { id: "compaction.summary", group: "conversation", category: "history", label: "Compaction summary", icon: "archive", color: "#78716c", match: { event: "assistant", where: { op: "Summary" } } },
    { id: "assistant.response", group: "conversation", category: "history", label: "Assistant response", icon: "message", color: "#059669", match: { event: "assistant" } },
    // Tool I/O
    { id: "tool.call", group: "tool-io", category: "toolIO", aspect: "Tool calls", label: "Tool call", icon: "terminal", color: "#475569", match: { event: "tool_call" } },
    { id: "tool.result", group: "tool-io", category: "toolIO", label: "Tool result", icon: "output", color: "#f47230", match: { event: "tool_result" } },
    { id: "subagent.exchange", group: "tool-io", category: "toolIO", aspect: "Sub-agents", label: "Sub-agent exchange", icon: "git-branch", color: "#db2777", match: [{ event: "sub_agent_start" }, { event: "sub_agent_complete" }] },
    // Other
    { id: "media", group: "other", category: "other", aspect: "Files", label: "Media", icon: "image", color: "#0284c7" },
    { id: "hook", group: "other", category: "other", label: "Hook", icon: "anchor", color: "#57534e", match: { event: "hook" }, description: "kiro-cli records that a hook ran, not its output size." },
    { id: "cache", group: "other", category: "other", label: "Prompt cache", icon: "database", color: "#94a3b8", description: "Not recorded by kiro-cli." },
    { id: "unattributed", group: "other", category: "other", label: "Unattributed", icon: "help", color: "#9ca3af", description: "Part of a reported category that no block on disk explains." },
    { id: "unknown", group: "other", category: "other", label: "Unknown event", icon: "alert", color: "#525252", match: { event: "unknown" } },
  ],
  windowSizes: {},
};

/** Icon names the UI can draw. A manifest that names another icon is rejected. */
export const ICONS = [
  "cpu", "wrench", "plug", "list", "users", "zap", "compass", "folder", "file", "brain", "box",
  "paperclip", "book-open", "download", "message-dashed", "user", "lightbulb", "archive", "message",
  "terminal", "output", "git-branch", "image", "anchor", "database", "help", "alert", "star", "tag",
  "flag", "shield", "search", "globe", "code", "key",
] as const;

export const MATCH_EVENTS = [
  "user", "assistant", "tool_call", "tool_result", "sub_agent_start", "sub_agent_complete", "hook", "steering_doc", "unknown",
] as const;
