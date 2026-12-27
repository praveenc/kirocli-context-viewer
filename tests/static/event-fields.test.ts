// Every field of a normalized event has a reader outside the adapter (#97).
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";
import { REPO } from "../helpers/live-writer.js";

const EVENTS = join(REPO, "src", "core", "adapter", "events.ts");
const ALLOW = [
  "tombstone.tokensBefore", // a figure that Kiro CLI reports (D-01)
  "SessionMeta.id", // the tests compare it with the folder name
  "Decoded.reason", // the only value is "malformed"
  // The ledger copies these four as one object.
  "Breakdown.images", "Breakdown.imageBytes", "Breakdown.documents", "Breakdown.documentBytes",
];

/** The event kind, or the type name, that a field belongs to. */
function owner(n: ts.Node): string {
  for (let p = n.parent; p; p = p.parent) {
    const kind = ts.isTypeLiteralNode(p) ? p.members.find((m) => m.name?.getText() === "kind") : undefined;
    if (kind && ts.isPropertySignature(kind)) return kind.type!.getText().replaceAll('"', "");
    if (ts.isInterfaceDeclaration(p) || ts.isTypeAliasDeclaration(p)) return p.name.text;
  }
  return "";
}

it("AC-30 every field of a normalized event is read outside the adapter", () => {
  const cfg = ts.parseJsonConfigFileContent(ts.readConfigFile(join(REPO, "tsconfig.json"), (p) => ts.sys.readFile(p)).config, ts.sys, REPO);
  const names = cfg.fileNames.filter((f) => relative(REPO, f).startsWith("src"));
  if (!names.includes(EVENTS)) names.push(EVENTS);
  const service = ts.createLanguageService({
    getScriptFileNames: () => names,
    getScriptVersion: () => "0",
    getScriptSnapshot: (f) => (ts.sys.fileExists(f) ? ts.ScriptSnapshot.fromString(readFileSync(f, "utf8")) : undefined),
    getCurrentDirectory: () => REPO,
    getCompilationSettings: () => cfg.options,
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    fileExists: (f) => ts.sys.fileExists(f),
    readFile: (f) => ts.sys.readFile(f),
    directoryExists: (d) => ts.sys.directoryExists(d),
    getDirectories: (d) => ts.sys.getDirectories(d),
  });
  const sf = service.getProgram()!.getSourceFile(EVENTS)!;
  const unread = new Set<string>();
  let fields = 0;
  const visit = (n: ts.Node): void => {
    if (ts.isPropertySignature(n)) {
      fields += 1;
      const refs = service.findReferences(EVENTS, n.name.getStart()) ?? [];
      const read = refs.some((r) => r.references.some((x) => !relative(REPO, x.fileName).startsWith(join("src", "core", "adapter"))));
      if (!read) unread.add(`${owner(n)}.${n.name.getText()}`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  expect(fields).toBeGreaterThan(50);
  expect([...unread].sort()).toEqual([...ALLOW].sort());
});
