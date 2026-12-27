// Manifest load, validation, merge and matching (spec section 6.3, NFR-M1).
import { createHash } from "node:crypto";
import { ASPECTS, CATEGORY_IDS, type Aspect, type BlockTypeDef, type CategoryId, type GroupId, type Manifest, type ManifestMatch } from "../types.js";
import type { FsPort } from "../store/fsport.js";
import { BUILTIN_MANIFEST, ICONS, MATCH_EVENTS } from "./builtin.js";

type MatchValue = string | number | boolean;
/** Flat fields of one event, as the `where` clause of a matcher sees them. */
export type MatchView = { event: string } & Record<string, MatchValue | undefined>;

export interface CompiledManifest {
  manifest: Manifest;
  version: string;
  byId: Map<string, BlockTypeDef>;
  /** Types with a matcher, in match order. */
  matchers: { def: BlockTypeDef; match: ManifestMatch }[];
  /** Why the user manifest was rejected, when it was. */
  userError?: string;
  userTypes: number;
}

const GROUPS: readonly GroupId[] = ["always-on", "on-demand", "conversation", "tool-io", "other"];
const ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
/** Keys that earlier versions accepted but never used (issue #46). A manifest with one is rejected. */
const REMOVED_KEYS: Record<string, string> = {
  charsFrom: "is not supported: the size of a block is always the character count of its event content",
  titleFrom: "is not supported: the viewer makes each title from the event (the tool and its main argument)",
};
const KEY_RE = /^[A-Za-z][A-Za-z0-9_.]{0,63}$/;
const MAX_TYPES = 200;
const MAX_BYTES = 256 * 1024;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

class ManifestError extends Error {}

function fail(path: string, msg: string): never {
  throw new ManifestError(`${path}: ${msg}`);
}

function validMatch(m: unknown, path: string): ManifestMatch {
  if (!isObj(m)) fail(path, "must be an object");
  for (const k of Object.keys(m)) if (k !== "event" && k !== "where") fail(`${path}.${k}`, "unknown key");
  if (typeof m.event !== "string" || !(MATCH_EVENTS as readonly string[]).includes(m.event)) {
    fail(`${path}.event`, `must be one of ${MATCH_EVENTS.join(", ")}`);
  }
  const out: ManifestMatch = { event: m.event };
  if (m.where !== undefined) {
    if (!isObj(m.where)) fail(`${path}.where`, "must be an object");
    const where: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(m.where)) {
      if (!KEY_RE.test(k)) fail(`${path}.where.${k}`, "is not a valid key");
      if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") fail(`${path}.where.${k}`, "must be a string, number or boolean");
      where[k] = v;
    }
    out.where = where;
  }
  return out;
}

/** Validate one type. `base` is the type that it overrides, so it may name only some fields. */
function validType(t: unknown, path: string, base?: BlockTypeDef): BlockTypeDef {
  if (!isObj(t)) fail(path, "must be an object");
  const allowed = new Set(["id", "group", "label", "icon", "color", "category", "aspect", "match", "description"]);
  for (const k of Object.keys(t)) if (!allowed.has(k)) fail(`${path}.${k}`, Object.hasOwn(REMOVED_KEYS, k) ? REMOVED_KEYS[k]! : "unknown key");
  const merged: Record<string, unknown> = { ...(base ?? {}), ...t };
  if (typeof merged.id !== "string" || !ID_RE.test(merged.id)) fail(`${path}.id`, "must match ^[a-z0-9][a-z0-9._-]{0,63}$");
  if (!(GROUPS as readonly unknown[]).includes(merged.group)) fail(`${path}.group`, `must be one of ${GROUPS.join(", ")}`);
  if (typeof merged.label !== "string" || !merged.label.trim() || merged.label.length > 40) fail(`${path}.label`, "must be 1 to 40 characters");
  if (!(ICONS as readonly unknown[]).includes(merged.icon)) fail(`${path}.icon`, `must be one of ${ICONS.join(", ")}`);
  if (typeof merged.color !== "string" || !COLOR_RE.test(merged.color)) fail(`${path}.color`, "must be a #rrggbb color");
  if (!(CATEGORY_IDS as readonly unknown[]).includes(merged.category)) fail(`${path}.category`, `must be one of ${CATEGORY_IDS.join(", ")}`);
  const def: BlockTypeDef = {
    id: merged.id,
    group: merged.group as GroupId,
    label: merged.label,
    icon: merged.icon as string,
    color: merged.color,
    category: merged.category as CategoryId,
  };
  if (merged.aspect !== undefined) {
    if (!(ASPECTS as readonly unknown[]).includes(merged.aspect)) fail(`${path}.aspect`, `must be one of ${ASPECTS.join(", ")}`);
    def.aspect = merged.aspect as Aspect;
  }
  if (merged.match !== undefined) {
    def.match = Array.isArray(merged.match)
      ? merged.match.map((m, i) => validMatch(m, `${path}.match[${i}]`))
      : validMatch(merged.match, `${path}.match`);
  }
  const d = merged.description;
  if (d !== undefined) {
    if (typeof d !== "string" || d.length > 200) fail(`${path}.description`, "must be a string of at most 200 characters");
    def.description = d;
  }
  return def;
}

/** Validate a user manifest object. Throws ManifestError with a path and a reason. */
function validateManifest(raw: unknown, builtin: Manifest = BUILTIN_MANIFEST): Manifest {
  if (!isObj(raw)) fail("manifest", "must be a JSON object");
  for (const k of Object.keys(raw)) if (!["schema", "version", "types", "windowSizes"].includes(k)) fail(k, "unknown key");
  if (raw.schema !== 1) fail("schema", "must be 1");
  if (!Array.isArray(raw.types)) fail("types", "must be an array");
  if (raw.types.length > MAX_TYPES) fail("types", `has more than ${MAX_TYPES} entries`);
  const known = new Map(builtin.types.map((t) => [t.id, t]));
  const seen = new Set<string>();
  const types = raw.types.map((t, i) => {
    const id = isObj(t) ? t.id : undefined;
    const def = validType(t, `types[${i}]`, typeof id === "string" ? known.get(id) : undefined);
    if (seen.has(def.id)) fail(`types[${i}].id`, `duplicates ${def.id}`);
    seen.add(def.id);
    return def;
  });
  const out: Manifest = { schema: 1, types };
  if (raw.windowSizes !== undefined) {
    if (!isObj(raw.windowSizes)) fail("windowSizes", "must be an object");
    const ws: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw.windowSizes)) {
      if (typeof v !== "number" || !Number.isInteger(v) || v <= 0 || v > 100_000_000) fail(`windowSizes.${k}`, "must be a positive integer");
      ws[k] = v;
    }
    out.windowSizes = ws;
  }
  return out;
}

/**
 * Merge a validated user manifest over the built-in one. A user type with a built-in id replaces
 * that type in place. A new user type is matched before every built-in type, so it can specialize
 * a built-in match (for example one tool's results).
 */
function mergeManifests(builtin: Manifest, user?: Manifest): Manifest {
  if (!user) return builtin;
  const overrides = new Map(user.types.map((t) => [t.id, t]));
  const builtinIds = new Set(builtin.types.map((t) => t.id));
  const fresh = user.types.filter((t) => !builtinIds.has(t.id));
  return {
    schema: 1,
    types: [...fresh, ...builtin.types.map((t) => overrides.get(t.id) ?? t)],
    windowSizes: { ...(builtin.windowSizes ?? {}), ...(user.windowSizes ?? {}) },
  };
}

export function compileManifest(m: Manifest, userError?: string, userTypes = 0): CompiledManifest {
  const version = createHash("sha256").update(JSON.stringify(m)).digest("hex").slice(0, 12);
  const matchers: CompiledManifest["matchers"] = [];
  for (const def of m.types) {
    if (!def.match) continue;
    for (const match of Array.isArray(def.match) ? def.match : [def.match]) matchers.push({ def, match });
  }
  const c: CompiledManifest = { manifest: m, version, byId: new Map(m.types.map((t) => [t.id, t])), matchers, userTypes };
  if (userError) c.userError = userError;
  return c;
}

export const BUILTIN = compileManifest(BUILTIN_MANIFEST);

/** First type whose matcher fits the view, in merged order. */
export function matchType(c: CompiledManifest, view: MatchView): BlockTypeDef | undefined {
  for (const { def, match } of c.matchers) {
    if (match.event !== view.event) continue;
    let ok = true;
    for (const [k, v] of Object.entries(match.where ?? {})) {
      if (view[k] !== v) {
        ok = false;
        break;
      }
    }
    if (ok) return def;
  }
  return undefined;
}

/** Load the user manifest at `path` and merge it. A missing file is not an error. */
export function loadManifest(path: string | undefined, fs: FsPort): CompiledManifest {
  if (!path) return BUILTIN;
  const st = fs.stat(path);
  if (!st) return BUILTIN;
  if (!st.isFile) return compileManifest(BUILTIN_MANIFEST, "user manifest is not a regular file");
  if (st.size > MAX_BYTES) return compileManifest(BUILTIN_MANIFEST, `user manifest is larger than ${MAX_BYTES} bytes`);
  const buf = fs.readFile(path);
  if (!buf) return compileManifest(BUILTIN_MANIFEST, "user manifest could not be read");
  let raw: unknown;
  try {
    raw = JSON.parse(buf.toString("utf8"));
  } catch (e) {
    return compileManifest(BUILTIN_MANIFEST, `user manifest is not valid JSON: ${(e as Error).message}`);
  }
  try {
    const user = validateManifest(raw);
    return compileManifest(mergeManifests(BUILTIN_MANIFEST, user), undefined, user.types.length);
  } catch (e) {
    if (e instanceof ManifestError) return compileManifest(BUILTIN_MANIFEST, `user manifest rejected: ${e.message}`);
    throw e;
  }
}

/** Validate a manifest given as an object, for tests and tools. Returns the error text or the compiled result. */
export function tryManifest(raw: unknown): { ok: true; compiled: CompiledManifest } | { ok: false; error: string } {
  try {
    const user = validateManifest(raw);
    return { ok: true, compiled: compileManifest(mergeManifests(BUILTIN_MANIFEST, user), undefined, user.types.length) };
  } catch (e) {
    if (e instanceof ManifestError) return { ok: false, error: e.message };
    throw e;
  }
}
