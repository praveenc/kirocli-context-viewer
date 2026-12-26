// A small markdown view for steering files, skills and system instructions. It builds React
// elements only, so HTML in a file shows as text. Links show their address and do not open: the
// viewer makes no network calls.
import type { JSX, ReactNode } from "react";
import { markRedactions } from "./JsonView.js";

const INLINE = /(`+)(.+?)\1|\*\*(.+?)\*\*|__(.+?)__|(?<![\w*])\*(?!\s)(.+?)\*(?![\w*])|(?<![\w_])_(?!\s)(.+?)_(?![\w_])|!?\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g;

function inline(text: string): ReactNode {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(<span key={`t${last}`}>{markRedactions(text.slice(last, m.index))}</span>);
    const k = m.index;
    if (m[2] !== undefined) out.push(<code key={k}>{markRedactions(m[2])}</code>);
    else if (m[3] !== undefined || m[4] !== undefined) out.push(<strong key={k}>{inline((m[3] ?? m[4])!)}</strong>);
    else if (m[5] !== undefined || m[6] !== undefined) out.push(<em key={k}>{inline((m[5] ?? m[6])!)}</em>);
    else out.push(<span key={k} className="md-link" title={m[8]}>{markRedactions(m[7] || m[8]!)}</span>);
    last = m.index + m[0].length;
  }
  if (last === 0) return markRedactions(text);
  if (last < text.length) out.push(<span key={`t${last}`}>{markRedactions(text.slice(last))}</span>);
  return out;
}

interface Item {
  indent: number;
  ordered: boolean;
  text: string;
}

const ITEM = /^(\s*)([-*+]|\d{1,4}[.)])\s+(.*)$/;

function list(items: Item[], key: number): JSX.Element {
  const base = items[0]!.indent;
  const rows: { text: string; sub: Item[] }[] = [];
  for (const it of items) {
    if (it.indent > base + 1 && rows.length) rows.at(-1)!.sub.push(it);
    else rows.push({ text: it.text, sub: [] });
  }
  const body = rows.map((r, i) => (
    <li key={i}>
      {inline(r.text)}
      {r.sub.length > 0 && list(r.sub, 0)}
    </li>
  ));
  return items[0]!.ordered ? <ol key={key}>{body}</ol> : <ul key={key}>{body}</ul>;
}

const cells = (l: string): string[] => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

function blocks(src: string): ReactNode[] {
  const L = src.split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  const until = (stop: (l: string) => boolean): string[] => {
    const from = i;
    while (i < L.length && !stop(L[i]!)) i++;
    return L.slice(from, i);
  };
  if (L[0] === "---") {
    const end = L.indexOf("---", 1);
    if (end > 0) {
      out.push(<pre key="front" className="md-front">{markRedactions(L.slice(1, end).join("\n"))}</pre>);
      i = end + 1;
    }
  }
  while (i < L.length) {
    const l = L[i]!;
    const key = i;
    const fence = /^\s*(```+|~~~+)/.exec(l)?.[1];
    const head = /^(#{1,6})\s+(.*?)\s*#*$/.exec(l);
    if (!l.trim()) i++;
    else if (fence) {
      i++;
      const code = until((x) => x.trim().startsWith(fence));
      i++;
      out.push(<pre key={key}>{markRedactions(code.join("\n"))}</pre>);
    } else if (head) {
      i++;
      // The view sits under an h3, so the levels of the file start at h4.
      const H = `h${Math.min(6, head[1]!.length + 3)}` as "h4" | "h5" | "h6";
      out.push(<H key={key} data-level={head[1]!.length}>{inline(head[2]!)}</H>);
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) {
      i++;
      out.push(<hr key={key} />);
    } else if (ITEM.test(l)) {
      const items: Item[] = [];
      while (i < L.length && L[i]!.trim()) {
        const m = ITEM.exec(L[i]!);
        if (m) items.push({ indent: m[1]!.length, ordered: /\d/.test(m[2]!), text: m[3]! });
        else items.at(-1)!.text += ` ${L[i]!.trim()}`;
        i++;
      }
      out.push(list(items, key));
    } else if (l.includes("|") && /^\s*\|?\s*:?-{2,}/.test(L[i + 1] ?? "")) {
      const rows = until((x) => !x.includes("|"));
      out.push(
        <div key={key} className="md-table">
          <table>
            <thead><tr>{cells(rows[0]!).map((c, k) => <th key={k}>{inline(c)}</th>)}</tr></thead>
            <tbody>{rows.slice(2).map((r, j) => <tr key={j}>{cells(r).map((c, k) => <td key={k}>{inline(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
    } else if (l.startsWith(">")) {
      out.push(<blockquote key={key}>{inline(until((x) => !x.startsWith(">")).map((x) => x.replace(/^>\s?/, "")).join(" "))}</blockquote>);
    } else {
      const from = i++;
      until((x) => !x.trim() || /^\s*(```|~~~)|^#{1,6}\s|^>/.test(x) || ITEM.test(x));
      out.push(<p key={key}>{inline(L.slice(from, i).join(" "))}</p>);
    }
  }
  return out;
}

export function Markdown({ source }: { source: string }): JSX.Element {
  return <div className="md" data-testid="markdown" tabIndex={0} role="region" aria-label="Content">{blocks(source)}</div>;
}
