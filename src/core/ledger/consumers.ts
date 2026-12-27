// What the status and the call of a block say about it. Pure and free of Node modules: the server and
// the UI both use it.
import type { Block } from "../types.js";

/** True for a call that gave nothing useful back, and for its result. */
export function isBad(b: Block): boolean {
  return b.status === "failed" || b.status === "denied" || b.status === "cancelled";
}

/** True for the block of the call itself, false for its result. */
export function isCallBlock(b: Block): boolean {
  return b.call !== undefined && b.call.id === b.id;
}
