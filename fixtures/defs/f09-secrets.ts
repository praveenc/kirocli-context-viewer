import { Clock, Trace, sessionContext, sessionJson, type FixtureDef } from "./lib.js";

// Every redaction pattern in spec section 12, planted in tool results and a prompt.
// All values are invented or are the documented example values from public docs.
const sid = "sess_09000000-0000-4000-8000-000000000009";
const clock = new Clock("2026-11-10T09:00:00.000Z");
const t = new Trace(clock, { agent: "demo-helper", model: "claude-opus-5.5" });

const jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJkZW1vLXVzZXIiLCJpYXQiOjE3MDAwMDAwMDB9.c2lnbmF0dXJlLWludmVudGVkLWZvci10ZXN0cw";
const bearer = "Bearer abcDEF123ghiJKL456mnoPQR789stuVWX0yz";
const pem = "-----BEGIN PRIVATE KEY-----\nMIIBVQIBADANBgkqhkiG9w0BAQEFAASCAT8wggE7AgEAAkEAinventedinventedinvented\nAQIDAQABAkBinventedkeymaterialonlyfortestsxxxxxxxxxxxxxxxxxxxxxxxxxx\n-----END PRIVATE KEY-----";
const akid = "AKIAIOSFODNN7EXAMPLE";
const secretKey = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";

const jsonResult = {
  token: "tok_invented_0001",
  client_secret: "sec_invented_0002",
  password: "hunter2-invented",
  passwd: "passwd-invented",
  api_key: "key_invented_0003",
  "api-key": "key_invented_0004",
  Authorization: "Basic ZGVtbzppbnZlbnRlZA==",
  cookie: "sid=invented-cookie-0005",
  credentials: "cred-invented-0006",
  private_key: "pk-invented-0007",
  session_id: "sessid-invented-0008",
  harmless: "this value stays visible",
};

const headers = "HTTP/1.1 200 OK\nAuthorization: Basic aW52ZW50ZWQ6aGVhZGVy\nCookie: theme=dark; auth=invented-cookie-0009\nContent-Type: text/plain\n";
const url = "https://demo-user:invented-pass@git.example.test/demo/repo.git";

t.agentNote(sessionContext("Claude Opus 5.5"))
  .user(`Use the key ${akid} with the secret aws_secret_access_key=${secretKey} to list the bucket.`, { tag: "prompt_1" })
  .turnStart("e0900000-0000-4000-8000-000000000001", "prompt_1")
  .call("t1", "read_file", { path: "/work/demo/config.json" }, { kind: "read" })
  .result("t1", JSON.stringify(jsonResult, null, 2))
  .call("t2", "execute_bash", { command: "curl -i https://api.example.test/me" }, { kind: "execute" })
  .result("t2", `${headers}\nAuthorization: ${bearer}\n\nid_token=${jwt}\n\nExit Code: 0`)
  .call("t3", "read_file", { path: "/work/demo/key.pem" }, { kind: "read" })
  .result("t3", pem)
  .call("t4", "execute_bash", { command: "git remote -v" }, { kind: "execute" })
  .result("t4", `origin\t${url} (fetch)\n\nExit Code: 0`)
  .usage(1.0)
  .assistant("Say", "I found credentials in the files. I will not repeat them.")
  .usage(1.1);

export const f09: FixtureDef = {
  name: "f09-secrets",
  workspaceHash: "0a09000000000009",
  sessionId: sid,
  sessionJson: sessionJson({
    id: sid,
    title: "Fixture: secrets",
    agent: "demo-helper",
    model: "claude-opus-5.5",
    effort: "medium",
    workspace: "/work/demo",
    createdAt: "2026-11-10T09:00:00.000Z",
    lastModifiedAt: clock.now(),
  }),
  lines: t.lines,
  secrets: [
    { kind: "aws access key id", value: akid },
    { kind: "aws secret key", value: secretKey },
    ...Object.entries(jsonResult)
      .filter(([k]) => k !== "harmless")
      .map(([k, v]) => ({ kind: `json key ${k}`, value: v })),
    { kind: "authorization header", value: "Basic aW52ZW50ZWQ6aGVhZGVy" },
    { kind: "cookie header", value: "theme=dark; auth=invented-cookie-0009" },
    { kind: "bearer token", value: "abcDEF123ghiJKL456mnoPQR789stuVWX0yz" },
    { kind: "jwt", value: jwt },
    { kind: "pem private key", value: pem },
    { kind: "url user info", value: "demo-user:invented-pass" },
  ],
  notes: "One prompt with an AWS access key id and secret key. Tool results with every sensitive JSON key, Authorization and Cookie headers, a bearer token, a JWT, a PEM private key and a URL with user info. The key harmless must stay visible.",
};
