import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { REPO } from "../helpers/live-writer.js";

function files(dir: string): string[] {
  const out: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.(ts|tsx)$/.test(e) && !e.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

// Whole files that are entry points: their exports are not checked.
const ENTRY_FILES = new Set(["src/cli/kcv.ts", "src/web/main.tsx"]);

// Exports that are public on purpose. Key: "<file>#<name>". Keep this list short.
const ALLOW: Record<string, string> = {};

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** Resolve a relative specifier ("./a.js", "../b") to a repo file, or undefined. */
function resolveSpec(from: string, spec: string): string | undefined {
  if (!spec.startsWith(".")) return undefined;
  const base = resolve(dirname(from), spec);
  const stem = base.replace(/\.(js|jsx|mjs)$/, "");
  for (const c of [`${stem}.ts`, `${stem}.tsx`, join(stem, "index.ts"), join(stem, "index.tsx"), base]) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return undefined;
}

function exportedNames(sf: ts.SourceFile): string[] {
  const names: string[] = [];
  const hasExport = (n: ts.Node): boolean => (ts.canHaveModifiers(n) ? ts.getModifiers(n) : undefined)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;
  const isDefault = (n: ts.Node): boolean => (ts.canHaveModifiers(n) ? ts.getModifiers(n) : undefined)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword) ?? false;
  for (const st of sf.statements) {
    if (ts.isVariableStatement(st) && hasExport(st)) {
      for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name)) names.push(d.name.text);
    } else if ((ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st) || ts.isEnumDeclaration(st)) && hasExport(st) && !isDefault(st) && st.name) {
      names.push(st.name.text);
    } else if (ts.isExportDeclaration(st) && !st.moduleSpecifier && st.exportClause && ts.isNamedExports(st.exportClause)) {
      for (const el of st.exportClause.elements) names.push(el.name.text);
    }
  }
  return names;
}

/** "<file>#<name>" for every import or re-export of a named binding; "<file>#*" for namespace, dynamic and star use. */
function collectUses(file: string, sf: ts.SourceFile, uses: Set<string>): void {
  const mark = (spec: string, name: string): void => {
    const t = resolveSpec(file, spec);
    if (t) uses.add(`${relative(REPO, t)}#${name}`);
  };
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
      const spec = n.moduleSpecifier.text;
      const c = n.importClause;
      if (c?.namedBindings && ts.isNamedImports(c.namedBindings)) for (const el of c.namedBindings.elements) mark(spec, (el.propertyName ?? el.name).text);
      else if (c?.namedBindings && ts.isNamespaceImport(c.namedBindings)) mark(spec, "*");
      if (c?.name) mark(spec, "default");
      if (!c) mark(spec, "*");
    } else if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
      const spec = n.moduleSpecifier.text;
      if (n.exportClause && ts.isNamedExports(n.exportClause)) for (const el of n.exportClause.elements) mark(spec, (el.propertyName ?? el.name).text);
      else mark(spec, "*");
    } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const a = n.arguments[0];
      if (a && ts.isStringLiteralLike(a)) mark(a.text, "*");
    } else if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument) && ts.isStringLiteral(n.argument.literal)) {
      mark(n.argument.literal.text, n.qualifier ? (ts.isIdentifier(n.qualifier) ? n.qualifier.text : n.qualifier.right.text) : "*");
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}

describe("static unused exports", () => {
  it("AC-30 every export under src/ is imported by another file", () => {
    const srcFiles = files(join(REPO, "src"));
    const all = [...srcFiles, ...files(join(REPO, "tests")), ...files(join(REPO, "scripts"))];
    const uses = new Set<string>();
    for (const f of all) collectUses(f, parse(f), uses);
    const unused: string[] = [];
    for (const f of srcFiles) {
      const rel = relative(REPO, f);
      if (ENTRY_FILES.has(rel)) continue;
      if (uses.has(`${rel}#*`)) continue;
      for (const name of exportedNames(parse(f))) {
        const key = `${rel}#${name}`;
        if (!uses.has(key) && !(key in ALLOW)) unused.push(key);
      }
    }
    expect(unused).toEqual([]);
  });

  it("AC-30 the export allow list has no stale entries", () => {
    for (const key of Object.keys(ALLOW)) {
      const [rel, name] = key.split("#") as [string, string];
      expect(existsSync(join(REPO, rel)) && exportedNames(parse(join(REPO, rel))).includes(name), key).toBe(true);
    }
  });
});
