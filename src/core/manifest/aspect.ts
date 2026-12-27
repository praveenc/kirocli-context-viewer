// The harness part that a block type counts in. Free of Node modules, because the UI uses it too.
import type { Aspect, BlockTypeDef, CategoryId } from "../types.js";

const BY_CATEGORY: Record<CategoryId, Aspect> = {
  kiroInstructions: "System prompt",
  toolSpecs: "Tool schemas",
  mcpTools: "Tool schemas",
  agentsIndex: "Sub-agents",
  skillsIndex: "Skills",
  powersIndex: "Skills",
  skills: "Skills",
  steering: "Steering",
  memory: "Steering",
  workspace: "Steering",
  attachedFiles: "Files",
  history: "Conversation",
  toolIO: "Tool output",
  other: "Other",
};

export function aspectOf(def: Pick<BlockTypeDef, "aspect" | "category">): Aspect {
  return def.aspect ?? BY_CATEGORY[def.category];
}
