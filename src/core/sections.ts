// The shape of a long text: runs of lines that start the same way, for example 860 lines of
// console output inside a test run. The inspector uses it to show the start of the heaviest part.
import type { TextPart, TextSection } from "./types.js";

/** A run shorter than this joins the lines around it. */
const MIN_RUN = 8;
/** Longest repeating pattern, in lines: a log entry often takes two to four lines. */
const MAX_PERIOD = 4;

const OTHER = "other lines";

/** What a line starts with. Digits, indents and quoted values do not count. */
function shape(line: string): string {
  const word = /^\s*(\S{1,40})/.exec(line)?.[1];
  return word === undefined ? "" : word.replace(/\d+/g, "#");
}

const KNOWN: [RegExp, string][] = [
  [/^stdout \|/, "console.log output"],
  [/^stderr \|/, "console.error output"],
  [/^\s*[✓✔√]/, "passing tests"],
  [/^\s*[✗✘×]/, "failing tests"],
  [/^\s*PASS\b/, "passing test files"],
  [/^\s*at \S+/, "stack trace"],
];

function commonPrefix(a: string, b: string): string {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.slice(0, i);
}

function labelOf(lines: string[], start: number, end: number, period: number): string {
  for (let i = start; i < start + period; i++) for (const [re, label] of KNOWN) if (re.test(lines[i]!)) return label;
  let prefix = lines[start]!;
  for (let i = start + period; i < end && prefix; i += period) prefix = commonPrefix(prefix, lines[i]!);
  prefix = prefix.trim().slice(0, 60);
  return prefix.length >= 2 ? `lines starting with “${prefix}”` : "similar lines";
}

/**
 * Split lines into runs with the same shape. Lines count from 0 and `end` is exclusive. The runs
 * cover every line, in order. The work is linear in the number of lines.
 */
export function sectionsOf(lines: string[]): TextSection[] {
  const n = lines.length;
  const key = lines.map(shape);
  const out: TextSection[] = [];
  const push = (label: string, start: number, end: number): void => {
    const last = out.at(-1);
    if (last && last.label === label) last.end = end;
    else out.push({ label, start, end, share: 0 });
  };
  let i = 0;
  while (i < n) {
    let end = i;
    let period = 1;
    for (let p = 1; p <= MAX_PERIOD; p++) {
      let j = i + p;
      while (j < n && key[j] === key[j - p]) j++;
      if (j - i > end - i && j - i >= p * 2) {
        end = j;
        period = p;
      }
    }
    const blank = key.slice(i, i + period).every((k) => k === "");
    if (end - i >= MIN_RUN && !blank) {
      push(labelOf(lines, i, end, period), i, end);
      i = end;
    } else {
      const next = blank ? end : i + 1;
      push(OTHER, i, Math.max(next, i + 1));
      i = Math.max(next, i + 1);
    }
  }
  for (const s of out) s.share = n > 0 ? (s.end - s.start) / n : 0;
  return out;
}

/**
 * The longest run, when it is worth pointing at: at least 30 percent of the text, and not all of it.
 */
export function heaviest(sections: TextSection[]): TextSection | undefined {
  let best: TextSection | undefined;
  for (const s of sections) if (s.label !== OTHER && (!best || s.end - s.start > best.end - best.start)) best = s;
  return best && best.share >= 0.3 && best.share < 0.98 ? best : undefined;
}

/** Outputs up to this many lines are shown whole. */
const SHORT_LINES = 40;
const HEAD = 10;
const HEAVY = 8;
const TAIL = 6;

/** The first look at a long text: its first lines, the start of its heaviest run and its last lines. */
export function firstLook(lines: string[], sections: TextSection[]): TextPart[] {
  const n = lines.length;
  if (n <= SHORT_LINES) return [{ from: 0, lines }];
  const heavy = heaviest(sections);
  const spans: [number, number][] = [[0, HEAD]];
  if (heavy) spans.push([heavy.start, Math.min(heavy.end, heavy.start + HEAVY)]);
  spans.push([n - TAIL, n]);
  const out: TextPart[] = [];
  let at = 0;
  for (const [a, b] of spans.sort((x, y) => x[0] - y[0])) {
    const from = Math.max(a, at);
    if (from >= b) continue;
    const last = out.at(-1);
    if (last && last.from + last.lines.length === from) last.lines.push(...lines.slice(from, b));
    else out.push({ from, lines: lines.slice(from, b) });
    at = b;
  }
  return out;
}
