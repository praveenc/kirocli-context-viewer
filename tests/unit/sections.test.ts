// The shape of long texts for the inspector (D-108).
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { firstLook, heaviest, sectionsOf } from "../../src/core/sections.js";

const passing = Array.from({ length: 30 }, (_, i) => ` ✓ case ${i} ${i}ms`);
const logs = Array.from({ length: 200 }, (_, i) => [`stdout | a.test.ts > x`, `{ render: ${i} }`]).flat();
const text = ["> test", "", ...passing, ...logs, " Tests  1 failed", " Duration 8s"];

describe("sections", () => {
  it("AC-22 a long run is found, labeled and measured, also when an entry takes two lines", () => {
    const s = sectionsOf(text);
    const h = heaviest(s)!;
    expect(h.label).toBe("console.log output");
    expect([h.start, h.end]).toEqual([32, 432]);
    expect(h.share).toBeCloseTo(400 / text.length, 6);
    expect(s.map((x) => x.label)).toEqual(["other lines", "passing tests", "console.log output", "other lines"]);
  });

  it("AC-22 a run without a known label is named after its common start, and a uniform text has no heaviest part", () => {
    const rows = Array.from({ length: 50 }, (_, i) => `GET /api/items/${i} 200`);
    expect(heaviest(sectionsOf(["a", "b", "c", ...rows]))!.label).toBe("lines starting with “GET /api/items/”");
    expect(heaviest(sectionsOf(rows))).toBeUndefined();
    expect(heaviest(sectionsOf(["one", "two", "three"]))).toBeUndefined();
  });

  it("AC-22 the first look holds the first lines, the start of the heaviest part and the last lines", () => {
    const parts = firstLook(text, sectionsOf(text));
    expect(parts.map((p) => [p.from, p.lines.length])).toEqual([[0, 10], [32, 8], [text.length - 6, 6]]);
    expect(firstLook(["a", "b"], [])).toEqual([{ from: 0, lines: ["a", "b"] }]);
  });

  it("AC-22 sections cover every line once, in order, for any text", async () => {
    const line = fc.oneof(fc.constant(""), fc.constantFrom("a 1", "a 2", "  b", "stdout | x", "{ y }"), fc.string({ maxLength: 12 }));
    await fc.assert(
      fc.property(fc.array(line, { maxLength: 300 }), (lines) => {
        const s = sectionsOf(lines);
        let at = 0;
        for (const x of s) {
          expect(x.start).toBe(at);
          expect(x.end).toBeGreaterThan(x.start);
          at = x.end;
        }
        expect(at).toBe(lines.length);
        const parts = firstLook(lines, s);
        for (const p of parts) expect(p.lines).toEqual(lines.slice(p.from, p.from + p.lines.length));
      }),
    );
  });

  it("AC-22 100,000 lines take well under a second", () => {
    const t0 = performance.now();
    sectionsOf(Array.from({ length: 100_000 }, (_, i) => (i % 5000 < 2500 ? "" : `row ${i} ${i % 7}`)));
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});
