import { afterEach, describe, expect, it } from "vitest";
import { fmtInt, fmtTokens, setNumberStyle } from "../../src/web/lib/format.js";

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
