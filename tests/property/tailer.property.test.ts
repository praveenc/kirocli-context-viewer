import { mkdtempSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LineFramer } from "../../src/core/tail/framer.js";
import type { FramedLine } from "../../src/core/tail/framer.js";
import { Tailer } from "../../src/core/tail/tailer.js";

// Content: ASCII, multi-byte UTF-8, CR, and empty lines, as bytes.
const piece = fc.oneof(
  fc.constant("\n"),
  fc.constant("\r\n"),
  fc.constant("é"),
  fc.constant("日本語"),
  fc.constant("😀"),
  fc.string({ maxLength: 8 }),
);
const content = fc.array(piece, { maxLength: 40 }).map((a) => Buffer.from(a.join(""), "utf8"));
const cuts = fc.array(fc.nat(1000), { maxLength: 12 });

function split(buf: Buffer, rawCuts: number[]): Buffer[] {
  const pts = [...new Set(rawCuts.map((c) => (buf.length ? c % (buf.length + 1) : 0)))].sort((a, b) => a - b);
  const out: Buffer[] = [];
  let prev = 0;
  for (const p of [...pts, buf.length]) {
    out.push(buf.subarray(prev, p));
    prev = p;
  }
  return out;
}

function reference(buf: Buffer): { lines: FramedLine[]; pending: number } {
  const lines: FramedLine[] = [];
  let start = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x0a) {
      lines.push({ line: lines.length, offset: start, length: i - start, bytes: buf.subarray(start, i) });
      start = i + 1;
    }
  }
  return { lines, pending: buf.length - start };
}

const plain = (ls: FramedLine[]) => ls.map((l) => ({ line: l.line, offset: l.offset, length: l.length, hex: l.bytes.toString("hex") }));

describe("tailer properties", () => {
  it("AC-03 the framer yields the same lines for every chunking of the same bytes", async () => {
    await fc.assert(
      fc.property(content, cuts, (buf, c) => {
        const f = new LineFramer();
        const got: FramedLine[] = [];
        for (const part of split(buf, c)) got.push(...f.push(part));
        const ref = reference(buf);
        expect(plain(got)).toEqual(plain(ref.lines));
        expect(f.pending).toBe(ref.pending);
        expect(f.offset + f.pending).toBe(buf.length);
      }),
      { numRuns: 200 },
    );
  });

  it("AC-03 the tailer yields the same events for every chunking of appended bytes", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kcv-tail-prop-"));
    let n = 0;
    try {
      await fc.assert(
        fc.property(content, cuts, fc.integer({ min: 1, max: 64 }), (buf, c, chunkBytes) => {
          const file = join(dir, `t${n++}.jsonl`);
          writeFileSync(file, "");
          const t = new Tailer(file, { chunkBytes });
          const got: FramedLine[] = [];
          t.on("lines", (ls: FramedLine[]) => got.push(...ls));
          let resets = 0;
          t.on("reset", () => resets++);
          for (const part of split(buf, c)) {
            appendFileSync(file, part);
            t.readNow();
          }
          expect(resets).toBe(0);
          expect(plain(got)).toEqual(plain(reference(buf).lines));
        }),
        { numRuns: 60 },
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
