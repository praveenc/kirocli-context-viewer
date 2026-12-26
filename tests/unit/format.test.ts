import { afterEach, describe, expect, it } from "vitest";
import { fmtAgo, fmtInt, fmtMs, fmtTokens, setNumberStyle } from "../../src/web/lib/format.js";

describe("unit of counts", () => {
  afterEach(() => setNumberStyle("k"));

  it("k is the default, and every size uses it", () => {
    const want: [number, string][] = [[0, "0"], [4, "<0.01k"], [5.8, "0.01k"], [147, "0.15k"], [494, "0.49k"], [999, "1k"], [1194, "1.2k"], [7993, "8k"], [12_345, "12.3k"], [196_000, "196k"], [1_000_000, "1,000k"]];
    for (const [n, text] of want) {
      expect(fmtTokens(n)).toBe(text);
      expect(fmtInt(n)).toBe(text);
    }
  });

  it("M keeps three decimals below one million", () => {
    setNumberStyle("M");
    const want: [number, string][] = [[0, "0"], [147, "<0.001M"], [1194, "0.001M"], [11_693, "0.012M"], [196_000, "0.196M"], [1_000_000, "1M"], [1_250_000, "1.3M"]];
    for (const [n, text] of want) expect(fmtTokens(n)).toBe(text);
  });

  it("raw shows every digit, with one decimal for tokens below 10", () => {
    setNumberStyle("raw");
    expect(fmtInt(192_871)).toBe("192,871");
    expect(fmtTokens(812)).toBe("812");
    expect(fmtTokens(4.25)).toBe("4.3");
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
