// A keyed hash of block content, to find repeated reads. The key is random and lives as long as the
// process, so a hash that reaches the browser says nothing about the content it was made from.
import { hash, randomBytes } from "node:crypto";

const KEY = randomBytes(16).toString("hex");

export function contentHash(text: string): string {
  return hash("sha256", KEY + text, "base64url").slice(0, 16);
}
