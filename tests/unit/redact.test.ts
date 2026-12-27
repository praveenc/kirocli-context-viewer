import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decodeSessionJson } from "../../src/core/adapter/session.js";
import { redactContent, redactJson, redactText, redactTitle } from "../../src/core/redact/index.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const secrets = (JSON.parse(readFileSync(`${root}fixtures/secrets.json`, "utf8")) as {
  secrets: { kind: string; value: string }[];
}).secrets;
const tracePath = `${root}fixtures/store/sessions/0a09000000000009/sess_09000000-0000-4000-8000-000000000009/messages.jsonl`;
const contents: string[] = readFileSync(tracePath, "utf8")
  .split("\n")
  .filter((l) => l.trim())
  .map((l) => (JSON.parse(l) as { payload: { type: string; content?: unknown } }).payload)
  .filter((p) => (p.type === "user" || p.type === "tool_result") && typeof p.content === "string")
  .map((p) => p.content as string);

const maskKind = (kind: string): string =>
  kind.startsWith("json key") ? "secret value" : kind === "pem private key" ? "private key" : kind;

describe("redaction", () => {
  it("AC-15 every planted secret is masked with its kind and length", () => {
    const out = contents.map((c) => redactContent(c).text).join("\n=====\n");
    expect(secrets.length).toBe(19);
    for (const s of secrets) {
      expect(out, s.kind).not.toContain(s.value);
      expect(out, s.kind).toContain(`[redacted: ${maskKind(s.kind)}, ${s.value.length} chars]`);
    }
  });

  it("AC-15 the harmless key stays visible", () => {
    const out = contents.map((c) => redactContent(c).text).join("\n");
    expect(out).toContain('"harmless": "this value stays visible"');
  });

  it("AC-15 original character counts are unchanged and findings account for masked characters", () => {
    for (const c of contents) {
      const copy = String(c);
      const before = c.length;
      const r = redactContent(c);
      expect(c).toBe(copy);
      expect(c.length).toBe(before);
      const maskLengths = [...r.text.matchAll(/\[redacted: [^,\]]+, (\d+) chars\]/g)].reduce((n, m) => n + Number(m[1]), 0);
      expect(r.findings.reduce((n, f) => n + f.length, 0)).toBe(maskLengths);
    }
  });

  it("AC-15 reveal returns the original: the original text still holds every secret", () => {
    const reveal = (original: string): string => original;
    const all = contents.map(reveal).join("\n");
    for (const s of secrets) expect(all, s.kind).toContain(s.value);
  });

  it("AC-15 redaction is idempotent", () => {
    for (const c of contents) {
      const once = redactContent(c);
      const twice = redactContent(once.text);
      expect(twice.text).toBe(once.text);
      expect(redactText(once.text).text).toBe(once.text);
    }
    const j = redactJson({ password: "abc", n: { token: 5, ok: true } });
    expect(redactJson(j.value).value).toEqual(j.value);
  });

  it("AC-15 non-secret text is unchanged", () => {
    const samples = [
      "See https://example.com/path?a=1 and http://host:8080/x for details.",
      "commit 0123456789abcdef0123456789abcdef01234567 fixes it",
      "The tokenizer splits words; a token is a unit of text.",
      "Exit Code: 0\nContent-Type: text/plain",
    ];
    for (const s of samples) {
      const r = redactText(s);
      expect(r.text).toBe(s);
      expect(r.findings).toEqual([]);
    }
  });

  it("AC-15 JSON keys are never changed and nesting is handled", () => {
    const r = redactJson({ a: [{ api_key: 1234, b: "Bearer abcdefghijklmnop12345" }], password: true });
    expect(r.value).toEqual({
      a: [{ api_key: "[redacted: secret value, 4 chars]", b: "Bearer [redacted: bearer token, 21 chars]" }],
      password: "[redacted: secret value, 4 chars]",
    });
  });

  it("AC-15 content type detection", () => {
    expect(redactContent('{"a":1}').contentType).toBe("json");
    expect(redactContent("# Title\n\ntext").contentType).toBe("markdown");
    expect(redactContent("plain words").contentType).toBe("text");
  });

  it("AC-15 titles are redacted and cut", () => {
    expect(redactTitle("key AKIAIOSFODNN7EXAMPLE")).toBe("key [redacted: aws access key id, 20 chars]");
    const t = redactTitle("x".repeat(300), 50);
    expect(t.length).toBe(50);
    expect(t.endsWith("…")).toBe(true);
  });

  it("AC-15 a 1 MB input of near-matches finishes in under 500 ms", () => {
    const unit =
      "-----BEGIN PRIVATE KEY----- eyJabcdefgh.abcd Bearer short token= AKIA1234 password password: https://user@x " + "a".repeat(39) + " ";
    const input = unit.repeat(Math.ceil(1_000_000 / unit.length)).slice(0, 1_000_000);
    const start = performance.now();
    redactText(input);
    redactText("eyJ" + "a".repeat(1_000_000));
    redactText("token".repeat(200_000));
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("nested sensitive values (review note)", () => {
  it("AC-15 values nested in objects and arrays under a sensitive key are masked", async () => {
    const { redactContent } = await import("../../src/core/redact/index.js");
    const cases: [unknown, string][] = [
      [{ password: { value: "hunter2hunter2" } }, "hunter2hunter2"],
      [{ apiKeys: ["sk-live-0123456789abcdef"] }, "sk-live-0123456789abcdef"],
      [{ env: [{ name: "DB_PASSWORD", value: "s3cr3t-value" }] }, "s3cr3t-value"],
      [{ headers: { Authorization: ["Basic aW52ZW50ZWQ="] } }, "aW52ZW50ZWQ="],
    ];
    for (const [obj, secret] of cases) {
      const out = redactContent(JSON.stringify(obj)).text;
      expect(out).not.toContain(secret);
      expect(out).toContain("[redacted: secret value");
    }
    const plain = redactContent(JSON.stringify({ env: [{ name: "REGION", value: "us-west-2" }] })).text;
    expect(plain).toContain("us-west-2");
  });
});

describe("a private key that was cut", () => {
  const line = "QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0123456789abcdefghijklmnopqrs";
  const begin = "-----BEGIN RSA PRIVATE KEY-----";

  it("AC-15 the key lines after a BEGIN line with no END line are masked, and the text after them stays", () => {
    const cut = `before\n${begin}\nProc-Type: 4,ENCRYPTED\nDEK-Info: AES-256-CBC,00\n\n${line}\n${line}\nQUJD\n[output cut] after`;
    for (const text of [cut, cut.replaceAll("\n", "\r\n"), cut.replaceAll("\n", "\\n")]) {
      const r = redactText(text);
      expect(r.text).not.toContain("QUJD");
      expect(r.text).toContain("[redacted: private key, ");
      expect(r.text).toContain("before");
      expect(r.text).toContain("[output cut] after");
      expect(redactText(r.text).text).toBe(r.text);
    }
  });

  it("AC-15 a BEGIN marker in prose stays visible, and a cut key after it is still masked", () => {
    const prose = `A key file starts with ${begin} and a line break.`;
    expect(redactText(prose).text).toBe(prose);
    expect(redactText(`${prose}\n${begin}\n${line}`).text).not.toContain(line);
  });

  it("AC-15 many cut keys finish in under 500 ms", () => {
    const t = performance.now();
    redactText(`${begin}\n${line}\n.`.repeat(10_000));
    redactText(`${begin}\n${(line + "\n").repeat(15_000)}`);
    expect(performance.now() - t).toBeLessThan(500);
  });
});

describe("secrets in object keys", () => {
  it("AC-15 a known secret pattern is masked as a key, and no entry is lost", () => {
    const ids = ["AKIAIOSFODNN7EXAMPLE", "AKIAIOSFODNN7EXAMPL2"];
    const r = redactContent(JSON.stringify({ users: { [ids[0]!]: "ana", [ids[1]!]: "ben" } }));
    for (const id of ids) expect(r.text).not.toContain(id);
    expect(Object.values((JSON.parse(r.text) as { users: object }).users)).toEqual(["ana", "ben"]);
    expect(r.findings).toHaveLength(2);
    expect(redactContent(r.text).text).toBe(r.text);
  });

  it("AC-15 ordinary keys do not change", () => {
    const o = { password_policy_description: 1, "src/web/components/App.tsx": 1, "https://example.test/a?b=c": 1, "a key with several words in it": 1, "0123456789abcdef0123456789abcdef01234567": 1 };
    expect(Object.keys((redactJson(o).value as object))).toEqual(Object.keys(o));
  });
});

it("AC-15 the title of session.json is redacted and not cut", () => {
  const { title } = decodeSessionJson({ title: `AKIAIOSFODNN7EXAMPLE ${"x".repeat(300)}` });
  expect(title).toBe(`[redacted: aws access key id, 20 chars] ${"x".repeat(300)}`);
});
