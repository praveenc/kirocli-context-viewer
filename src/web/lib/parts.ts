// The harness parts as the page shows them: one color, one explanation, and an ink that reads on it.
import type { Aspect } from "../../core/types.js";

type Rgb = [number, number, number];
type Pair = readonly [light: string, dark: string];

const HEX: Record<Aspect, Pair> = {
  "System prompt": ["#7c8597", "#7f9bb3"],
  "Tool schemas": ["#00a88a", "#80cbc4"],
  Skills: ["#6a4ce2", "#ed99fa"],
  Steering: ["#2f8f3a", "#6fd640"],
  Files: ["#d79b00", "#3b86f7"],
  Conversation: ["#f47230", "#f1a23a"],
  "Tool calls": ["#a9afba", "#5e7a92"],
  "Tool output": ["#257de0", "#82aaff"],
  "Sub-agents": ["#e26fa0", "#ea79a3"],
  Other: ["#cdd1d8", "#3e5970"],
};
/** The card color of each theme, as in styles.css. */
const CARD: Pair = ["#ffffff", "#20354a"];

export const PART_TIP: Record<Aspect, string> = {
  "System prompt": "Kiro's own instructions, sent with every request.",
  "Tool schemas": "Descriptions of the tools the agent can call, sent with every request.",
  Skills: "The skill index, plus the body of any skill that was loaded.",
  Steering: "Steering files, agent resources, memory and workspace context.",
  Files: "Files and images attached during the conversation.",
  Conversation: "Prompts, reasoning, responses and compaction summaries.",
  "Tool calls": "The calls the agent made, with their arguments.",
  "Tool output": "What the tools returned.",
  "Sub-agents": "The index of sub-agents, and the exchanges with them.",
  Other: "Tokens that no block explains, hooks and unknown events.",
};

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Black or white, whichever has more contrast. The better of the two is always at least 4.5 to 1. */
const inkOn = (c: Rgb): string => (luminance(c) > 0.179 ? "#000" : "#fff");

export const partColor = (p: Aspect): string => `light-dark(${HEX[p].join(", ")})`;

/** A box in the color of a part, mixed with the card, and the color of the text on it. */
export function partFill(p: Aspect, share = 1): { background: string; color: string } {
  const c = HEX[p].map((hex, i) => {
    const card = rgb(CARD[i]!);
    return rgb(hex).map((v, k) => Math.round(v * share + card[k]! * (1 - share))) as Rgb;
  });
  return { background: `light-dark(${c.map((x) => `rgb(${x.join(" ")})`).join(", ")})`, color: `light-dark(${c.map(inkOn).join(", ")})` };
}
