// Read-only file-system port. Every method returns [] or null on any error and never throws.
import { closeSync, fstatSync, openSync, readFileSync, readSync, readdirSync, statSync } from "node:fs";

export interface FsStat {
  size: number;
  mtimeMs: number;
  isFile: boolean;
  isDirectory: boolean;
}

export interface FsPort {
  readdir(p: string): string[];
  stat(p: string): FsStat | null;
  readFile(p: string): Buffer | null;
  readRange(p: string, offset: number, length: number): Buffer | null;
}

export const nodeFs: FsPort = {
  readdir(p) {
    try {
      return readdirSync(p);
    } catch {
      return [];
    }
  },
  stat(p) {
    try {
      const s = statSync(p);
      return { size: s.size, mtimeMs: s.mtimeMs, isFile: s.isFile(), isDirectory: s.isDirectory() };
    } catch {
      return null;
    }
  },
  readFile(p) {
    try {
      return readFileSync(p);
    } catch {
      return null;
    }
  },
  readRange(p, offset, length) {
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0) return null;
    let fd: number | null = null;
    try {
      fd = openSync(p, "r");
      const size = fstatSync(fd).size;
      const n = Math.max(0, Math.min(length, size - offset));
      const buf = Buffer.alloc(n);
      let got = 0;
      while (got < n) {
        const r = readSync(fd, buf, got, n - got, offset + got);
        if (r <= 0) break;
        got += r;
      }
      return got === n ? buf : buf.subarray(0, got);
    } catch {
      return null;
    } finally {
      if (fd !== null) {
        try {
          closeSync(fd);
        } catch {
          // ignore
        }
      }
    }
  },
};
