// The content of a block, read from the server when the user opens it and shown the way its kind
// is meant to be read: markdown, highlighted JSON, plain text or command output.
import { useEffect, useState, type JSX, type ReactNode } from "react";
import type { Block, BlockContent } from "../../core/types.js";
import { fetchContent, fetchSpill, type ReadOptions } from "../lib/api.js";
import { JsonView, markRedactions } from "./JsonView.js";
import { LongText } from "./LongText.js";
import { Markdown } from "./Markdown.js";

/** Blocks, components and spill files the user chose to reveal. In memory only: gone on reload. */
const revealed = new Set<string>();

type Load<T> = { state: "loading" } | { state: "error"; message: string } | { state: "ok"; body: T };

/**
 * Run a request when `key` changes. An answer that arrives after a change is dropped. While the same
 * `item` is read again, its last answer stays on screen, so a live session does not blink.
 */
export function useLoad<T>(item: string, key: string, run: () => Promise<T>): Load<T> {
  const [res, setRes] = useState<{ item: string; load: Load<T> }>({ item, load: { state: "loading" } });
  useEffect(() => {
    let live = true;
    run().then(
      (body) => live && setRes({ item, load: { state: "ok", body } }),
      (e: unknown) => live && setRes({ item, load: { state: "error", message: (e as Error).message } }),
    );
    return () => {
      live = false;
    };
  }, [key]);
  return res.item === item ? res.load : { state: "loading" };
}

/** The reveal state of one item. */
export function useReveal(id: string): [boolean, () => void] {
  const [, redraw] = useState(0);
  return [
    revealed.has(id),
    () => {
      revealed.add(id);
      redraw((n) => n + 1);
    },
  ];
}

type Native = "markdown" | "plain" | "output";

/** How a block reads best. JSON is highlighted in every case. */
function nativeOf(b: Block): Native {
  if (b.id.startsWith("steering:") || b.id === "kiroInstructions:system" || typeof b.meta.skill === "string") return "markdown";
  return b.call || b.type === "unknown" ? "output" : "plain";
}

export function LoadState({ load }: { load: Load<unknown> }): JSX.Element | null {
  if (load.state === "loading") return <p className="muted" role="status">Loading…</p>;
  if (load.state === "error") return <p className="note" role="alert" data-testid="content-error">{load.message}</p>;
  return null;
}

export function ContentBody({ body, native, reveal, showAll }: { body: BlockContent; native: Native; reveal: () => void; showAll: () => void }): JSX.Element {
  let view: ReactNode = null;
  if (body.contentType === "json") {
    try {
      view = <JsonView value={JSON.parse(body.content) as unknown} />;
    } catch {
      view = <LongText body={body} showAll={showAll} />;
    }
  } else if (body.content !== "" || body.parts) {
    if (native === "markdown") view = <Markdown source={body.content} />;
    else if (native === "plain") view = <div className="plain" tabIndex={0} role="region" aria-label="Content">{markRedactions(body.content)}</div>;
    else view = <LongText body={body} showAll={showAll} />;
  }
  return (
    <>
      {body.redacted && (
        <div className="note reveal" data-testid="redaction-note">
          <span>{`${body.findings.length} secret ${body.findings.length === 1 ? "value" : "values"} masked.`}</span>
          <button type="button" className="btn" data-testid="reveal" onClick={reveal}>Reveal</button>
        </div>
      )}
      {view}
      {body.note && <p className="note">{body.note}</p>}
    </>
  );
}

function useBody(id: string, look: boolean, fetch: (o: ReadOptions) => Promise<BlockContent>): { load: Load<BlockContent>; reveal: () => void; showAll: () => void } {
  const [show, reveal] = useReveal(id);
  const [all, setAll] = useState("");
  const first = look && all !== id;
  const load = useLoad(id, `${id}|${show}|${first}`, () => fetch({ reveal: show, look: first }));
  return { load, reveal, showAll: () => setAll(id) };
}

/** The content of one block. */
export function BlockBody({ sessionId, block, testId }: { sessionId: string; block: Block; testId: string }): JSX.Element {
  const native = nativeOf(block);
  // The state of the block is in the key: an evicted or finished block is read again.
  const { load, reveal, showAll } = useBody(`${sessionId}/${block.id}`, native === "output", (o) => fetchContent(sessionId, block.id, o));
  if (load.state !== "ok") return <LoadState load={load} />;
  return (
    <div data-testid={testId}>
      <ContentBody body={load.body} native={native} reveal={reveal} showAll={showAll} />
      {load.body.spill && <Spill key={load.body.spill.url} url={load.body.spill.url} name={load.body.spill.name} />}
    </div>
  );
}

function SpillBody({ url, name }: { url: string; name: string }): JSX.Element {
  const { load, reveal, showAll } = useBody(`spill:${url}`, true, (o) => fetchSpill(url, o));
  return (
    <div data-testid="spill">
      <h4 className="mono">{name}</h4>
      {load.state === "ok" ? <ContentBody body={load.body} native="output" reveal={reveal} showAll={showAll} /> : <LoadState load={load} />}
    </div>
  );
}

function Spill({ url, name }: { url: string; name: string }): JSX.Element {
  const [open, setOpen] = useState(false);
  if (open) return <SpillBody url={url} name={name} />;
  return (
    <button type="button" className="btn" data-testid="open-spill" onClick={() => setOpen(true)}>
      Open the full tool output (not in the window)
    </button>
  );
}
