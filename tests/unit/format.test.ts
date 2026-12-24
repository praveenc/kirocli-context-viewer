import { afterEach, describe, expect, it } from "vitest";
import { fmtCompact, fmtInt, fmtTokens, setNumberStyle } from "../../src/web/lib/format.js";

describe("number style", () => {
  afterEach(() => setNumberStyle("full"));

  it("compact counts use k for thousands and M for millions", () => {
    expect(fmtCompact(999)).toBe("999");
    expect(fmtCompact(1000)).toBe("1k");
    expect(fmtCompact(12_345)).toBe("12.3k");
    expect(fmtCompact(192_871)).toBe("192.9k");
    expect(fmtCompact(999_949)).toBe("999.9k");
    expect(fmtCompact(999_950)).toBe("1M");
    expect(fmtCompact(1_000_000)).toBe("1M");
    expect(fmtCompact(1_250_000)).toBe("1.3M");
  });

  it("the style changes fmtInt and fmtTokens, and full is the default", () => {
    expect(fmtInt(192_871)).toBe("192,871");
    expect(fmtTokens(4.25)).toBe("4.3");
    setNumberStyle("compact");
    expect(fmtInt(192_871)).toBe("192.9k");
    expect(fmtTokens(1_000_000)).toBe("1M");
    expect(fmtTokens(812)).toBe("812");
    expect(fmtTokens(4.25)).toBe("4.3");
  });
});
