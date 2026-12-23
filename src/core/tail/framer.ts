// Byte-level line framing. Lines are split on 0x0A only, never on decoded text, so multi-byte
// UTF-8 characters split across chunks are safe and offsets are byte offsets.
// Text after the last newline is not a line until its newline arrives.

export interface FramedLine {
  /** Zero-based line index. */
  line: number;
  /** Byte offset of the first byte of the line. */
  offset: number;
  /** Byte length of the line, excluding the newline. A trailing \r is kept in `bytes`. */
  length: number;
  bytes: Buffer;
}

const LF = 0x0a;

export class LineFramer {
  private consumed: number;
  private nextLine: number;
  private parts: Buffer[] = [];
  private partLen = 0;

  constructor(
    private readonly startOffset = 0,
    private readonly startLine = 0,
  ) {
    this.consumed = startOffset;
    this.nextLine = startLine;
  }

  /** Bytes consumed into complete lines (including their newlines). */
  get offset(): number {
    return this.consumed;
  }

  /** Bytes held as a partial line. */
  get pending(): number {
    return this.partLen;
  }

  /** Index of the next complete line. */
  get line(): number {
    return this.nextLine;
  }

  reset(): void {
    this.consumed = this.startOffset;
    this.nextLine = this.startLine;
    this.parts = [];
    this.partLen = 0;
  }

  push(chunk: Buffer): FramedLine[] {
    const out: FramedLine[] = [];
    let from = 0;
    for (;;) {
      const nl = chunk.indexOf(LF, from);
      if (nl < 0) break;
      const tail = chunk.subarray(from, nl);
      let bytes: Buffer;
      if (this.partLen > 0) {
        this.parts.push(tail);
        bytes = Buffer.concat(this.parts, this.partLen + tail.length);
        this.parts = [];
        this.partLen = 0;
      } else {
        bytes = Buffer.from(tail); // copy: do not retain the caller's chunk
      }
      out.push({ line: this.nextLine++, offset: this.consumed, length: bytes.length, bytes });
      this.consumed += bytes.length + 1;
      from = nl + 1;
    }
    if (from < chunk.length) {
      const rest = Buffer.from(chunk.subarray(from));
      this.parts.push(rest);
      this.partLen += rest.length;
    }
    return out;
  }
}
