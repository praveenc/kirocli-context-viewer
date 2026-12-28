// Guards for the landing page in site/ (D-143): it asks no other host for a file, and what it repeats
// from the repository is still true.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { REPO } from "../helpers/live-writer.js";

const read = (p: string): string => readFileSync(join(REPO, p), "utf8");
const html = read("site/index.html");
const css = read("site/style.css");
const all = (re: RegExp, s: string): string[] => [...s.matchAll(re)].map((m) => m[1]!);

it("AC-30 the landing page loads only its own files, and each one exists", () => {
  const files = [...all(/\ssrc="([^"]+)"/g, html), ...all(/<link rel="(?:icon|preload|stylesheet)" href="([^"]+)"/g, html), ...all(/url\("([^"]+)"\)/g, css), "images/social.jpg"];
  expect(files.length).toBeGreaterThan(10);
  expect(files.filter((f) => /^(\w+:|\/)/.test(f) || !existsSync(join(REPO, "site", f)))).toEqual([]);
});

it("AC-30 the landing page links to every README and to files that exist", () => {
  const linked = all(/href="https:\/\/github\.com\/praveenc\/kirocli-context-viewer\/blob\/main\/([^"#]+)/g, html);
  expect(linked.filter((f) => !existsSync(join(REPO, f)))).toEqual([]);
  expect(readdirSync(REPO).filter((f) => /^README(\.\w+)?\.md$/.test(f) && !linked.includes(f))).toEqual([]);
});

it("AC-30 the landing page has the install commands and the Node.js version of the README and package.json", () => {
  const commands = /<code id="commands">([^<]+)</.exec(html)?.[1]?.split("\n") ?? [];
  expect(commands).toHaveLength(4);
  const readme = read("README.md").split("\n").map((l) => l.trim());
  expect(commands.filter((c) => !readme.includes(c))).toEqual([]);
  const node = (JSON.parse(read("package.json")) as { engines: { node: string } }).engines.node.replace(/^>=|\.0$/g, "");
  expect(html).toContain(`Node.js ${node} or later`);
});
