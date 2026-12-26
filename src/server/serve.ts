// `kcv serve`: start the viewer on 127.0.0.1 and print the URL and the bound address.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";

export interface ServeOptions {
  port: number;
  kiroHome: string;
  session?: string;
  open: boolean;
}

/** The built UI: dist/web next to dist/server in a package, or the repository's dist/web in development. */
export function findWebRoot(): string | undefined {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const p of [join(here, "..", "web"), join(here, "..", "..", "dist", "web")]) {
    if (existsSync(join(p, "index.html"))) return p;
  }
  return undefined;
}

function openBrowser(url: string): void {
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
  try {
    const child = spawn(cmd, [url], { stdio: "ignore", detached: true });
    child.on("error", () => process.stderr.write(`kcv: could not open a browser; open ${url} yourself\n`));
    child.unref();
  } catch {
    process.stderr.write(`kcv: could not open a browser; open ${url} yourself\n`);
  }
}

export async function serve(o: ServeOptions): Promise<number> {
  if (!existsSync(join(o.kiroHome, "sessions"))) {
    process.stderr.write(`kcv: no session store at ${join(o.kiroHome, "sessions")}. Run kiro-cli once, or pass --kiro-home.\n`);
  }
  const webRoot = findWebRoot();
  const app = createApp({ kiroHome: o.kiroHome, ...(webRoot ? { webRoot } : {}) });
  let info: { address: string; port: number; url: string };
  try {
    info = await app.listen(o.port);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    process.stderr.write(code === "EADDRINUSE" ? `kcv: port ${o.port} is in use. Pass --port with another port, or --port 0 for any free port.\n` : `kcv: ${(e as Error).message}\n`);
    return 1;
  }
  const url = o.session ? `${info.url}#/s/${o.session}` : info.url;
  process.stdout.write(`kcv listening on ${info.address}:${info.port}\n${url}\n`);
  if (!webRoot) process.stdout.write("The UI is not built. Run `npm run build` for the full view.\n");
  if (o.open) openBrowser(url);
  const stop = () => {
    app.close().then(() => process.exit(0), () => process.exit(1));
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  return -1; // keep running
}
