// Id patterns shared by the store, the server, the CLI and the web client. Ids come from disk and
// from URLs, so every place that accepts one checks it with these patterns.

/** A session directory name: sess_<uuid>. */
export const SESSION_ID_RE = /^sess_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A sub-execution id: the stem of a sub-executions/<id>.jsonl file. */
export const SUB_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
