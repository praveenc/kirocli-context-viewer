// Provenance helpers shared by every layer.
import type { Provenance } from "./types.js";

/** The weakest provenance of a set: estimated beats derived beats reported. An empty set is "reported". */
export function weakestProvenance(ps: Iterable<Provenance>): Provenance {
  let out: Provenance = "reported";
  for (const p of ps) {
    if (p === "estimated") return "estimated";
    if (p === "derived") out = "derived";
  }
  return out;
}
