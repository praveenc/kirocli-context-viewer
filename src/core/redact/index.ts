// Secret detection and masking (spec section 12). Pure: no file or network access.
// All patterns use bounded quantifiers and lookbehinds so they run in linear time.

export interface Finding {
  kind: string;
  length: number;
}

export const SENSITIVE_KEY = /token|secret|password|passwd|api[_-]?key|authorization|cookie|credential|private[_-]?key|session[_-]?id/i;

const MASK_PREFIX = "[redacted:";
const MASK_RE = /^\[redacted: .{1,40}, \d+ chars\]$/;

const mask = (kind: string, length: number): string => `${MASK_PREFIX} ${kind}, ${length} chars]`;

type Out = Finding[];

type Groups = Record<0 | 1 | 2 | 3 | 4, string>;

function sub(text: string, re: RegExp, fn: (m: Groups, offset: number) => string | null): string {
  return text.replace(re, (...args: unknown[]) => {
    const groups = args.slice(0, args.findIndex((a) => typeof a === "number")) as unknown as Groups;
    const offset = args.find((a) => typeof a === "number") as number;
    const r = fn(groups, offset);
    return r === null ? groups[0] : r;
  });
}

// The key lines after a BEGIN line with no END line, for a text that was cut: PEM headers and base64
// lines, with real or escaped line breaks, then one shorter last line.
const PEM_CUT = /(?:(?:[ \t\r\n]|\\[nr]){1,8}(?:(?:Proc-Type|DEK-Info):[^\r\n\\]{0,200}|[A-Za-z0-9+/=]{16,4096})){1,2000}(?:(?:[ \t\r\n]|\\[nr]){1,8}[A-Za-z0-9+/=]{1,15})?/y;

// PEM blocks: manual scan, so unterminated BEGIN lines cannot cause quadratic work.
function redactPem(text: string, out: Out): string {
  if (!text.includes("-----BEGIN ")) return text;
  const begin = /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----/g;
  const end = /-----END [A-Z ]{0,30}PRIVATE KEY-----/g;
  let result = "";
  let last = 0;
  let noEnd = false;
  for (;;) {
    const b = begin.exec(text);
    if (!b) break;
    const from = b.index + b[0].length;
    end.lastIndex = from;
    const e = noEnd ? null : end.exec(text);
    let stop: number;
    if (e) stop = e.index + e[0].length;
    else {
      noEnd = true;
      PEM_CUT.lastIndex = from;
      const cut = PEM_CUT.exec(text);
      if (!cut) continue; // the marker alone, for example in prose
      stop = from + cut[0].length;
    }
    out.push({ kind: "private key", length: stop - b.index });
    result += text.slice(last, b.index) + mask("private key", stop - b.index);
    last = stop;
    begin.lastIndex = stop;
  }
  return result + text.slice(last);
}

const JWT = /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{4,4096}\.[A-Za-z0-9_-]{4,4096}\.[A-Za-z0-9_-]{4,4096}/g;
const BEARER = /(?<![A-Za-z0-9])(Bearer[ \t]+)([A-Za-z0-9._~+/=-]{16,4096})/gi;
const AKID = /(?<![A-Z0-9])(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Z0-9])/g;
const AWS_SECRET_LABELED =
  /(?<![A-Za-z0-9])((?:aws[_-]?)?secret[_-]?(?:access[_-]?)?key|SecretAccessKey)(["']?[ \t]{0,3}[:=][ \t]{0,3}["']?)([A-Za-z0-9/+=]{40})(?![A-Za-z0-9/+=])/gi;
const AWS_SECRET_BARE = /(?<![A-Za-z0-9/+=_-])[A-Za-z0-9/+=]{40}(?![A-Za-z0-9/+=_-])/g;
const AUTH_HEADER = /(?<![A-Za-z0-9-])((?:proxy-)?authorization[ \t]*:[ \t]*)([^\r\n]{1,8192})/gi;
const COOKIE_HEADER = /(?<![A-Za-z0-9-])((?:set-)?cookie[ \t]*:[ \t]*)([^\r\n]{1,8192})/gi;
const URL_USERINFO = /(?<![A-Za-z0-9+.-])([A-Za-z][A-Za-z0-9+.-]{0,20}:\/\/)([^\s/@:?#]{1,256}:[^\s/@]{1,256})@/g;
const KEY_VALUE =
  /(?<![A-Za-z0-9_-])([A-Za-z0-9_-]{1,64})(["']?)([ \t]{0,3}[:=][ \t]{0,3})("[^"\r\n]{0,4096}"|'[^'\r\n]{0,4096}'|[^\s"',;&)}\]{[][^\s"',;&)}\]]{0,2047})/g;

export function redactText(text: string): { text: string; findings: Finding[] } {
  const findings: Finding[] = [];
  let t = redactPem(text, findings);

  t = sub(t, JWT, (m) => {
    const v = m[0] ?? "";
    findings.push({ kind: "jwt", length: v.length });
    return mask("jwt", v.length);
  });

  t = sub(t, BEARER, (m) => {
    findings.push({ kind: "bearer token", length: m[2].length });
    return m[1] + mask("bearer token", m[2].length);
  });

  t = sub(t, AKID, (m) => {
    findings.push({ kind: "aws access key id", length: m[0].length });
    return mask("aws access key id", m[0].length);
  });

  t = sub(t, AWS_SECRET_LABELED, (m) => {
    findings.push({ kind: "aws secret key", length: m[3].length });
    return m[1] + m[2] + mask("aws secret key", m[3].length);
  });

  if (t.includes("[redacted: aws access key id")) {
    t = sub(t, AWS_SECRET_BARE, (m, offset) => {
      if (!/[g-zG-Z/+]/.test(m[0])) return null; // plain hex (git SHAs) is not a secret key
      const near = t.slice(Math.max(0, offset - 250), offset + 290);
      if (!near.includes("[redacted: aws access key id")) return null;
      findings.push({ kind: "aws secret key", length: m[0].length });
      return mask("aws secret key", m[0].length);
    });
  }

  const header = (kind: string) => (m: Groups): string | null => {
    const value = m[2];
    if (value.startsWith(MASK_PREFIX) || /^[A-Za-z]+ \[redacted: bearer token, \d+ chars\]\s*$/.test(value)) return null;
    findings.push({ kind, length: value.length });
    return m[1] + mask(kind, value.length);
  };
  t = sub(t, AUTH_HEADER, header("authorization header"));
  t = sub(t, COOKIE_HEADER, header("cookie header"));

  t = sub(t, URL_USERINFO, (m) => {
    findings.push({ kind: "url user info", length: m[2].length });
    return m[1] + mask("url user info", m[2].length) + "@";
  });

  const full = t;
  t = sub(t, KEY_VALUE, (m, offset) => {
    const { 1: key, 2: quote, 3: sep, 4: raw } = m;
    if (!SENSITIVE_KEY.test(key)) return null;
    const q = raw[0] === '"' || raw[0] === "'" ? raw[0] : "";
    const inner = q ? raw.slice(1, -1) : raw;
    if (inner.length === 0 || inner.startsWith(MASK_PREFIX)) return null;
    if (!q && /^[ \t]\[redacted:/.test(full.slice(offset + m[0].length, offset + m[0].length + 12))) return null;
    findings.push({ kind: "secret value", length: inner.length });
    return `${key}${quote}${sep}${q}${mask("secret value", inner.length)}${q}`;
  });

  return { text: t, findings };
}

export function redactJson(value: unknown): { value: unknown; findings: Finding[] } {
  const findings: Finding[] = [];
  // A map can have a secret as its key. Two keys with the same mask must both stay.
  const keyIn = (o: object, k: string): string => {
    if (/^[\w-]{0,15}$/.test(k)) return k; // too short for every pattern: the usual key, kept fast
    const r = redactText(k);
    for (const f of r.findings) findings.push(f);
    let name = r.text;
    for (let n = 2; Object.hasOwn(o, name); n++) name = `${r.text} (${n})`;
    return name;
  };
  const walk = (v: unknown, sensitiveKey: boolean): unknown => {
    if (typeof v === "string") {
      if (sensitiveKey && v.length > 0 && !MASK_RE.test(v)) {
        findings.push({ kind: "secret value", length: v.length });
        return mask("secret value", v.length);
      }
      if (sensitiveKey) return v;
      const r = redactText(v);
      findings.push(...r.findings);
      return r.text;
    }
    if (typeof v === "number" || typeof v === "boolean") {
      if (!sensitiveKey) return v;
      const s = String(v);
      findings.push({ kind: "secret value", length: s.length });
      return mask("secret value", s.length);
    }
    // Everything under a sensitive key is masked, however deeply it is nested (spec section 12).
    if (Array.isArray(v)) return v.map((x) => walk(x, sensitiveKey));
    if (v !== null && typeof v === "object") {
      const o: Record<string, unknown> = {};
      const entries = Object.entries(v as Record<string, unknown>);
      // The name/value form: {"name": "DB_PASSWORD", "value": "..."} or {"key": ..., "value": ...}.
      const label = entries.find(([k, x]) => /^(name|key|id)$/i.test(k) && typeof x === "string" && SENSITIVE_KEY.test(x));
      for (const [k, x] of entries) o[keyIn(o, k)] = walk(x, sensitiveKey || SENSITIVE_KEY.test(k) || (label !== undefined && /^value$/i.test(k)));
      return o;
    }
    return v;
  };
  return { value: walk(value, false), findings };
}

function looksLikeMarkdown(text: string): boolean {
  return /^#{1,6}[ \t]+\S/m.test(text) || /^```/m.test(text) || /^[ \t]{0,3}(?:[-*+]|\d{1,3}\.)[ \t]+\S/m.test(text);
}

type ContentKind = { contentType: "json"; value: unknown } | { contentType: "markdown" | "text" };

/** The content type of a text, with the parsed value of a JSON object or array. */
export function contentKind(text: string): ContentKind {
  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return { contentType: "json", value: JSON.parse(trimmed) as unknown };
    } catch {
      // not JSON, fall through
    }
  }
  return { contentType: looksLikeMarkdown(text) ? "markdown" : "text" };
}

export function redactContent(text: string): {
  text: string;
  contentType: ContentKind["contentType"];
  findings: Finding[];
} {
  const kind = contentKind(text);
  if (kind.contentType === "json") {
    const r = redactJson(kind.value);
    return { text: JSON.stringify(r.value, null, 2), contentType: "json", findings: r.findings };
  }
  const r = redactText(text);
  return { text: r.text, contentType: kind.contentType, findings: r.findings };
}

export function redactTitle(text: string, max = 120): string {
  const t = redactText(text).text;
  return t.length <= max ? t : t.slice(0, Math.max(0, max - 1)) + "…";
}
