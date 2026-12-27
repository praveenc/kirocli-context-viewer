import { afterEach, describe, expect, it } from "vitest";
import { fmtAgo, fmtMs, fmtShare, fmtTokens, plural, setNumberStyle } from "../../src/web/lib/format.js";

describe("counts", () => {
  afterEach(() => setNumberStyle("short"));

  it("short numbers are the default", () => {
    const want: [number, string][] = [[0, "0"], [0.2, "<1"], [147.4, "147"], [999, "999"], [999.6, "1.0k"], [12_345, "12.3k"], [99_949, "99.9k"], [99_960, "100k"], [196_000, "196k"], [999_600, "1.00M"], [1_250_000, "1.25M"]];
    for (const [n, text] of want) expect(fmtTokens(n), String(n)).toBe(text);
  });

  it("full numbers show every digit", () => {
    setNumberStyle("full");
    expect(fmtTokens(192_871)).toBe("192,871");
    expect(fmtTokens(1_250_000)).toBe("1,250,000");
  });

  it("a share rounds before the number of decimals is chosen", () => {
    const want: [number, string][] = [[0, "0%"], [0.04, "<0.1%"], [3.21, "3.2%"], [9.94, "9.9%"], [9.96, "10%"], [41.6, "42%"]];
    for (const [n, text] of want) expect(fmtShare(n), String(n)).toBe(text);
    expect([plural(1, "turn"), plural(2, "turn"), plural(1200, "entry", "entries")]).toEqual(["1 turn", "2 turns", "1,200 entries"]);
  });
});

describe("times", () => {
  it("a value rounds before the unit is chosen", () => {
    const ms: [number, string][] = [[999.4, "999 ms"], [999.6, "1.0 s"], [59_949, "59.9 s"], [59_960, "1 min 0 s"], [119_600, "2 min 0 s"], [90_000, "1 min 30 s"]];
    for (const [n, text] of ms) expect(fmtMs(n)).toBe(text);
    const ago: [number, string][] = [[59, "59 s ago"], [60, "1 min ago"], [3569, "59 min ago"], [3590, "1 h ago"], [84_599, "23 h ago"], [86_390, "1 d ago"]];
    for (const [s, text] of ago) expect(fmtAgo(new Date(0).toISOString(), s * 1000)).toBe(text);
  });
});
