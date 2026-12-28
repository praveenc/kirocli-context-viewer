// @vitest-environment jsdom
// The pure parts of the dashboard: the chart scales, the replay pace, the routes and the part colors.
import { beforeEach, describe, expect, it } from "vitest";
import { ASPECTS, type Block } from "../../src/core/types.js";
import { axisStep, axisTop, binSize, mid, niceTop, placeLabel, replayPace, topBlocks } from "../../src/web/lib/chart.js";
import { back, clearFilter, close, open, readRoute, reset, toggle } from "../../src/web/lib/nav.js";
import { partColor, partFill } from "../../src/web/lib/parts.js";
import { getState, setState, type Sel } from "../../src/web/lib/store.js";

const SESSION = "sess_00000000-0000-4000-8000-000000000001";

describe("chart scales", () => {
  it("AC-12 the axes end above the highest value, and many requests share columns", () => {
    expect([1, 3.9, 9.6, 27, 78, 95].map(axisTop)).toEqual([5, 5, 15, 30, 100, 100]);
    expect([0, 7, 950, 1000, 15_000, 21_000, 65_000].map(niceTop)).toEqual([1, 8, 1000, 1000, 20_000, 30_000, 80_000]);
    expect(binSize(100, 800)).toBe(1);
    expect(binSize(4000, 800)).toBe(13);
  });

  it("AC-12 every percent axis has 3 to 6 grid lines, and the last one is its end (D-144)", () => {
    for (const top of [5, 10, 15, 20, 25, 30, 40, 50, 75, 100]) {
      const step = axisStep(top);
      expect(top % step, String(top)).toBe(0);
      expect(top / step + 1, String(top)).toBeGreaterThanOrEqual(3);
      expect(top / step + 1, String(top)).toBeLessThanOrEqual(6);
    }
  });

  it("AC-12 a jump label stands next to its step, above the line and clear of other labels (D-144)", () => {
    const area = { left: 50, right: 800, top: 20 };
    // The line is at 200, and goes up to 100 at x = 300.
    const line = (x1: number, x2: number): number => (x2 > 300 ? 100 : x1 < 300 ? 200 : 100);
    const one = placeLabel(120, 300, 200, 100, area, line, [])!;
    expect(one).toEqual({ x1: 174, x2: 294, y: 191 });
    // The same place is taken: the label goes one line up.
    expect(placeLabel(120, 300, 200, 100, area, line, [one])).toEqual({ x1: 174, x2: 294, y: 176 });
    // No room on the left: it starts at the step, above the new height.
    expect(placeLabel(260, 300, 200, 100, area, line, [])).toEqual({ x1: 305, x2: 565, y: 91 });
    expect(placeLabel(900, 300, 200, 100, area, line, [])).toBeUndefined();
  });

  it("AC-12 a replay takes at most about 12 seconds, however many requests it has", () => {
    expect(replayPace(7)).toEqual({ ms: 650, by: 1 });
    for (const n of [20, 100, 300, 5000]) {
      const { ms, by } = replayPace(n);
      expect(ms).toBeGreaterThanOrEqual(200);
      expect((n / by) * ms, `${n} requests`).toBeLessThanOrEqual(12_000);
    }
  });

  it("AC-12 the largest block of a request counts an evicted block, and not the startup or unattributed ones", () => {
    const b = (id: string, request: number, chars: number, type = "tool.result") => ({ id, request, chars, type, tokens: 0 }) as Block;
    const top = topBlocks([b("s", 0, 900), b("a", 1, 10), b("b", 1, 20), b("u", 1, 99, "unattributed")]);
    expect([...top].map(([r, x]) => [r, x.id])).toEqual([[1, "b"]]);
  });

  it("AC-12 a long name keeps its start and its end", () => {
    expect(mid("short", 10)).toBe("short");
    expect(mid("/work/app/src/components/Button.tsx", 20)).toBe("/work/app/src…ton.tsx");
  });
});

describe("routes", () => {
  beforeEach(() => {
    setState({ currentId: SESSION, sel: undefined, focus: undefined, replay: undefined, hist: [] });
    location.hash = `#/s/${SESSION}`;
  });

  it("AC-22 every item has an address that opens it again", () => {
    const all: Sel[] = [
      { k: "block", id: "m:12/3 a%" }, { k: "req", request: 0 }, { k: "turn", turn: -1 }, { k: "part", part: "Tool output" },
      { k: "cell", turn: 3, part: "Sub-agents" }, { k: "figure", id: "unused" }, { k: "sub", id: "run-1" }, { k: "sub", id: "run-1", block: "m:4" },
    ];
    for (const sel of all) {
      open(sel);
      expect(readRoute(), location.hash).toEqual({ session: SESSION, sel });
    }
  });

  it("AC-22 a broken address opens the session only", () => {
    for (const bad of ["b/%E0%A4%A", "p/No such part", "t/one", "x/1", "f/used"]) {
      location.hash = `#/s/${SESSION}/${bad}`;
      expect(readRoute(), bad).toEqual({ session: SESSION });
    }
    location.hash = "#/s/not-a-session/b/1";
    expect(readRoute()).toEqual({});
  });

  it("AC-20 a second choice of the same part clears it, Back returns, and Reset clears everything", () => {
    toggle({ k: "part", part: "Files" });
    expect(getState()).toMatchObject({ focus: { k: "part", part: "Files" }, sel: { k: "part", part: "Files" } });
    toggle({ k: "part", part: "Files" });
    expect(getState().focus).toBeUndefined();
    expect(getState().sel).toBeUndefined();

    toggle({ k: "turn", turn: 2 });
    open({ k: "block", id: "a" });
    back();
    expect(getState()).toMatchObject({ sel: { k: "turn", turn: 2 }, hist: [], focus: { k: "turn", turn: 2 } });
    close();
    expect(getState().sel).toBeUndefined();
    expect(getState().focus).toEqual({ k: "turn", turn: 2 });

    open({ k: "cell", turn: 2, part: "Files" });
    clearFilter();
    expect(getState().sel).toBeUndefined();
    setState({ replay: 3, focus: { k: "turn", turn: 1 } });
    reset();
    expect(getState().replay).toBeUndefined();
    expect(getState().focus).toBeUndefined();
  });
});

describe("part colors", () => {
  const pairs = (s: string): string[] => /^light-dark\((.+)\)$/.exec(s)![1]!.split(/, (?=rgb|#)/);

  it("AC-26 no two harness parts share a color in one theme", () => {
    for (const theme of [0, 1]) expect(new Set(ASPECTS.map((p) => pairs(partColor(p))[theme])).size).toBe(ASPECTS.length);
  });

  it("AC-26 the text on a part has a contrast of at least 4.5 to 1 at every strength", () => {
    const lum = (rgb: number[]): number => {
      const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const p of ASPECTS)
      for (const share of [1, 0.72, 0.5, 0.25, 0.05]) {
        const { background, color } = partFill(p, share);
        pairs(background).forEach((bg, i) => {
          const l = lum(bg.match(/\d+/g)!.map(Number));
          const ink = pairs(color)[i] === "#fff" ? 1 : 0;
          expect((Math.max(l, ink) + 0.05) / (Math.min(l, ink) + 0.05), `${p} at ${share}, theme ${i}`).toBeGreaterThanOrEqual(4.5);
        });
      }
  });
});
