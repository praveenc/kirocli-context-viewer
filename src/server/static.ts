// Static files for the UI. The file map is built once from the build directory listing; a
// request path is looked up in the map and never joined onto a file-system path.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
};

interface StaticFile {
  body: Buffer;
  type: string;
}

const MAX_FILES = 500;

export function loadStatic(root: string | undefined): Map<string, StaticFile> {
  const files = new Map<string, StaticFile>();
  if (!root) return files;
  const walk = (dir: string) => {
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const e of entries) {
      if (files.size >= MAX_FILES) return;
      const p = join(dir, e);
      const st = statSync(p, { throwIfNoEntry: false });
      if (!st) continue;
      if (st.isDirectory()) walk(p);
      else if (st.isFile() && TYPES[extname(e)]) {
        const url = "/" + relative(root, p).split(sep).join("/");
        files.set(url, { body: readFileSync(p), type: TYPES[extname(e)]! });
      }
    }
  };
  walk(root);
  const index = files.get("/index.html");
  if (index) files.set("/", index);
  return files;
}

export const PLACEHOLDER_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>kcv</title></head>
<body><main><h1>kirocli-context-viewer</h1><p>The UI is not built. Run <code>npm run build</code>, then start <code>kcv</code> again.</p>
<p>The API is at <code>/api/sessions</code>.</p></main></body></html>`;
