// Moves through the page: what is open in the inspector, what the page is narrowed to, and the replay.
// The open item is in the address, so a link and the browser's Back button work.
import { SESSION_ID_RE } from "../../core/store/ids.js";
import { ASPECTS, type Aspect } from "../../core/types.js";
import { getState, setState, type Focus, type Sel } from "./store.js";

const FIGURES = ["unused", "failed", "credits"] as const;

function pathOf(s: Sel): string {
  const p = (...parts: (string | number)[]): string => parts.map((x) => encodeURIComponent(x)).join("/");
  if (s.k === "block") return p("b", s.id);
  if (s.k === "req") return p("r", s.request);
  if (s.k === "turn") return p("t", s.turn);
  if (s.k === "part") return p("p", s.part);
  if (s.k === "cell") return p("c", s.turn, s.part);
  if (s.k === "figure") return p("f", s.id);
  return s.block === undefined ? p("u", s.id) : p("u", s.id, s.block);
}

function parse(path: string): Sel | undefined {
  let a: string[];
  try {
    a = path.split("/").map(decodeURIComponent);
  } catch {
    return undefined; // a broken link opens the session only
  }
  const [k, x = "", y] = a;
  const n = /^-?\d{1,7}$/.test(x) ? Number(x) : undefined;
  const part = (v: string | undefined): Aspect | undefined => ASPECTS.find((p) => p === v);
  if (k === "b" && x) return { k: "block", id: x };
  if (k === "r" && n !== undefined) return { k: "req", request: n };
  if (k === "t" && n !== undefined) return { k: "turn", turn: n };
  const p = part(k === "p" ? x : y);
  if (k === "p" && p) return { k: "part", part: p };
  if (k === "c" && n !== undefined && p) return { k: "cell", turn: n, part: p };
  const f = FIGURES.find((id) => id === x);
  if (k === "f" && f) return { k: "figure", id: f };
  if (k === "u" && x) return y === undefined ? { k: "sub", id: x } : { k: "sub", id: x, block: y };
  return undefined;
}

const ROUTE = new RegExp(`^#/s/(${SESSION_ID_RE.source.slice(1, -1)})(?:/(.+))?$`, SESSION_ID_RE.flags);

export function readRoute(): { session?: string; sel?: Sel } {
  const m = ROUTE.exec(location.hash);
  if (!m) return {};
  const sel = m[2] ? parse(m[2]) : undefined;
  return sel ? { session: m[1]!, sel } : { session: m[1]! };
}

function show(sel: Sel | undefined): void {
  const id = getState().currentId;
  if (!id) return;
  const h = `#/s/${id}${sel ? `/${pathOf(sel)}` : ""}`;
  if (location.hash !== h) location.hash = h;
}

export const sameSel = (a: Sel | undefined, b: Sel | undefined): boolean => (a && b ? pathOf(a) === pathOf(b) : a === b);

/** Open an item. `focus` narrows the page too; null clears it, and undefined leaves it. */
export function open(sel: Sel, focus?: Focus | null): void {
  setState((s) => ({
    sel,
    hist: s.sel && !sameSel(s.sel, sel) ? [...s.hist, s.sel] : s.hist,
    ...(focus === undefined ? {} : { focus: focus ?? undefined }),
  }));
  show(sel);
}

export function close(): void {
  setState({ sel: undefined, hist: [] });
  show(undefined);
}

export function back(): void {
  const { hist } = getState();
  const sel = hist.at(-1);
  setState({ sel, hist: hist.slice(0, -1) });
  show(sel);
}

/** Narrow the page to a turn or a part and open it. The same choice again clears it. */
export function toggle(focus: Focus): void {
  const f = getState().focus;
  const on = f && (f.k === "turn" ? focus.k === "turn" && f.turn === focus.turn : focus.k === "part" && f.part === focus.part);
  if (on) {
    setState({ focus: undefined });
    close();
  } else open(focus, focus);
}

export function clearFilter(): void {
  setState({ focus: undefined });
  if (getState().sel?.k === "cell") close();
}

export function reset(): void {
  setState({ focus: undefined, replay: undefined });
  close();
}
