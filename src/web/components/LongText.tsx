// Command output and file reads: monospace, with the heaviest part marked. A long text first shows
// its first lines, the start of the heaviest part and its last lines.
import type { JSX } from "react";
import { heaviest } from "../../core/sections.js";
import type { BlockContent, TextPart, TextSection } from "../../core/types.js";
import { markRedactions } from "./JsonView.js";

const n = (x: number): string => x.toLocaleString("en-US");

/** The lines of one part, with the lines of the heaviest section in their own marked run. */
function Lines({ part, heavy }: { part: TextPart; heavy: TextSection | undefined }): JSX.Element {
  const end = part.from + part.lines.length;
  const a = heavy ? Math.min(Math.max(heavy.start, part.from), end) : end;
  const b = heavy ? Math.min(Math.max(heavy.end, part.from), end) : end;
  const cut = (from: number, to: number): string => part.lines.slice(from - part.from, to - part.from).join("\n");
  return (
    <>
      {a > part.from && <code className="lines">{markRedactions(cut(part.from, a))}</code>}
      {b > a && <code className="lines heavy" data-testid="heavy-lines">{markRedactions(cut(a, b))}</code>}
      {end > b && <code className="lines">{markRedactions(cut(b, end))}</code>}
    </>
  );
}

export function LongText({ body, showAll }: { body: BlockContent; showAll: () => void }): JSX.Element {
  const total = body.lineCount ?? body.content.split("\n").length;
  const heavy = heaviest(body.sections ?? []);
  const parts = body.parts ?? [{ from: 0, lines: body.content.split("\n") }];
  let at = 0;
  const shown = parts.reduce((s, p) => s + p.lines.length, 0);
  return (
    <div data-testid="long-text">
      {heavy && (
        <p className="heavy-label" data-testid="heavy-label">
          {`Heaviest part: ${heavy.label}, ${n(heavy.end - heavy.start)} of ${n(total)} lines (${Math.round(heavy.share * 100)}%).`}
        </p>
      )}
      <pre className={total <= 3 ? "output wrap-text" : "output"} tabIndex={0} aria-label="Output">
        {parts.map((p) => {
          const gap = p.from - at;
          at = p.from + p.lines.length;
          return (
            <span key={p.from}>
              {gap > 0 && <span className="gap">{`… ${n(gap)} lines hidden`}</span>}
              <Lines part={p} heavy={heavy} />
            </span>
          );
        })}
      </pre>
      {shown < total && (
        <button type="button" className="btn" onClick={showAll} data-testid="show-all-lines">{`Show all ${n(total)} lines`}</button>
      )}
    </div>
  );
}
