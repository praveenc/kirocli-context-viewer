// The family of a model as a small mark. Drawn by hand, so the page needs no outside file.
import type { JSX } from "react";

const FAMILIES: [RegExp, string, JSX.Element][] = [
  [/claude|opus|sonnet|haiku/, "Claude", <path key="i" d="M8 1.5v13M1.5 8h13M3.4 3.4l9.2 9.2M12.6 3.4l-9.2 9.2" stroke="#d97757" strokeWidth={1.9} strokeLinecap="round" />],
  [/gemini/, "Gemini", <path key="i" d="M8 1c.6 4 3 6.4 7 7-4 .6-6.4 3-7 7-.6-4-3-6.4-7-7 4-.6 6.4-3 7-7z" fill="#4285f4" />],
  [/gpt|codex|^o\d/, "OpenAI", <path key="i" d="M8 1.5l5.6 3.25v6.5L8 14.5l-5.6-3.25v-6.5zM8 1.5l2.4 5.1M13.6 4.75l-3.2 4.65M13.6 11.25L8 10.8M8 14.5L5.6 9.4M2.4 11.25l3.2-4.65M2.4 4.75L8 5.2" stroke="#10a37f" strokeWidth={1.3} strokeLinejoin="round" />],
];
const CHIP = <path d="M4.5 4.5h7v7h-7zM6.5 2v2.5M9.5 2v2.5M6.5 11.5V14M9.5 11.5V14M2 6.5h2.5M2 9.5h2.5M11.5 6.5H14M11.5 9.5H14" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />;

export function ModelIcon({ model }: { model: string }): JSX.Element {
  const f = FAMILIES.find(([re]) => re.test(model.toLowerCase()));
  return <svg className="model-icon" width={16} height={16} viewBox="0 0 16 16" fill="none" role="img" aria-label={f ? `${f[1]} model` : "Model"}>{f ? f[2] : CHIP}</svg>;
}
