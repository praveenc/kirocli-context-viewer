// Collapsible, highlighted JSON (FR-9, NFR-U2). Everything is inserted as React text nodes, never
// as HTML. Collapsed children are not rendered at all, so a large document renders fast.
import { memo, useState, type CSSProperties, type JSX, type ReactNode } from "react";

const PAGE = 100;
const LINE_STYLE: CSSProperties = { maxWidth: "120ch", whiteSpace: "pre-wrap", overflowWrap: "anywhere" };
const MASK = /\[redacted: [^\]]*\]/g;

/** Split text at redaction masks and wrap each mask in a marked span. Text nodes only. */
export function markRedactions(text: string): ReactNode {
  if (!text.includes("[redacted: ")) return text;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(MASK)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(
      <span key={m.index} className="redacted-mark">
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function Punct({ children }: { children: string }): JSX.Element {
  return <span className="json-punct">{children}</span>;
}

function Key({ name }: { name: string | number | undefined }): JSX.Element | null {
  if (name === undefined || typeof name === "number") return null;
  return (
    <>
      <span className="json-key">{JSON.stringify(name)}</span>
      <Punct>{": "}</Punct>
    </>
  );
}

function Scalar({ value }: { value: unknown }): JSX.Element {
  if (typeof value === "string") return <span className="json-string">{markRedactions(JSON.stringify(value))}</span>;
  if (typeof value === "number") return <span className="json-number">{String(value)}</span>;
  if (typeof value === "boolean") return <span className="json-boolean">{String(value)}</span>;
  return <span className="json-null">null</span>;
}

interface NodeProps {
  value: unknown;
  name?: string | number | undefined;
  path: string;
  depth: number;
  limit: number;
  last: boolean;
}

const Node = memo(function Node({ value, name, path, depth, limit, last }: NodeProps): JSX.Element {
  const isArr = Array.isArray(value);
  const isObj = !isArr && typeof value === "object" && value !== null;
  const [open, setOpen] = useState(depth <= limit);
  const [shown, setShown] = useState(PAGE);
  const comma = last ? null : <Punct>,</Punct>;
  if (!isArr && !isObj) {
    return (
      <div className="json-line" style={LINE_STYLE}>
        <Key name={name} />
        <Scalar value={value} />
        {comma}
      </div>
    );
  }
  const entries: [string | number, unknown][] = isArr
    ? (value as unknown[]).map((v, i) => [i, v])
    : Object.entries(value as Record<string, unknown>);
  const [o, c] = isArr ? ["[", "]"] : ["{", "}"];
  const n = entries.length;
  const unit = isArr ? (n === 1 ? "item" : "items") : n === 1 ? "key" : "keys";
  if (n === 0) {
    return (
      <div className="json-line" style={LINE_STYLE}>
        <Key name={name} />
        <Punct>{o + c}</Punct>
        {comma}
      </div>
    );
  }
  const toggle = (
    <button type="button" className="json-toggle" aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} ${path}`} onClick={() => setOpen(!open)}>
      {open ? "▾" : "▸"}
    </button>
  );
  if (!open) {
    return (
      <div className="json-line" style={LINE_STYLE}>
        {toggle}
        <Key name={name} />
        <Punct>{o}</Punct>
        <span className="json-ellipsis">{`…`}</span>
        <Punct>{c}</Punct>
        <span className="json-ellipsis">{` ${n} ${unit}`}</span>
        {comma}
      </div>
    );
  }
  const visible = entries.slice(0, shown);
  const rest = n - visible.length;
  return (
    <div className="json-node">
      <div className="json-line" style={LINE_STYLE}>
        {toggle}
        <Key name={name} />
        <Punct>{o}</Punct>
      </div>
      <div className="json-children">
        {visible.map(([k, v], i) => (
          <Node key={k} value={v} name={k} path={isArr ? `${path}[${k}]` : `${path}.${k}`} depth={depth + 1} limit={limit} last={i === n - 1} />
        ))}
        {rest > 0 && (
          <div className="json-line" style={LINE_STYLE}>
            <button type="button" className="json-more" onClick={() => setShown(shown + PAGE)}>
              {`Show ${rest} more`}
            </button>
          </div>
        )}
      </div>
      <div className="json-line" style={LINE_STYLE}>
        <Punct>{c}</Punct>
        {comma}
      </div>
    </div>
  );
});

export function JsonView({ value, initiallyExpandedDepth = 2 }: { value: unknown; initiallyExpandedDepth?: number }): JSX.Element {
  return (
    <div className="json" data-testid="json-view">
      <Node value={value} path="$" depth={0} limit={initiallyExpandedDepth} last />
    </div>
  );
}
