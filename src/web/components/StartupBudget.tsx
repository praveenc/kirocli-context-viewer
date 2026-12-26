// The startup budget (FR-11, R-6): every always-on block with its size at the first anchor after the
// always-on split, largest first. Before that anchor, the current always-on blocks are shown, and an
// earlier session's split is offered as a labeled preview.
import { useEffect, useRef, useState, type JSX } from "react";
import { weakestProvenance } from "../../core/provenance.js";
import type { Block, Preview } from "../../core/types.js";
import { fetchPreview, openItem } from "../lib/api.js";
import { fmtInt, fmtPct, fmtTokens } from "../lib/format.js";
import { typeOf, useNumberStyle, useStore } from "../lib/store.js";
import { Num, Panel, Prov, TypeBadge } from "./common.js";
import "./feed.css";

function hasSplit(blocks: Block[]): boolean {
  return blocks.some((b) => b.id === "kiroInstructions:system" && b.provenance.chars === "derived");
}

function byTokens(a: Block, b: Block): number {
  return b.tokens - a.tokens;
}

export function StartupBudget(): JSX.Element | null {
  useNumberStyle();
  const data = useStore((s) => s.data);
  const types = useStore((s) => s.types);
  const sessionId = data?.id;
  const needsPreview = data ? !hasSplit(data.blocks) : false;
  const asked = useRef(new Set<string>());
  const [pv, setPv] = useState<{ id: string; preview: Preview | null; error?: string } | null>(null);
  useEffect(() => {
    if (!sessionId || !needsPreview || asked.current.has(sessionId)) return;
    asked.current.add(sessionId);
    fetchPreview(sessionId).then(
      (preview) => setPv({ id: sessionId, preview }),
      (e: unknown) => setPv({ id: sessionId, preview: null, error: (e as Error).message }),
    );
  }, [sessionId, needsPreview]);
  if (!data) return null;
  const source = data.startup ? data.startup.blocks : data.blocks;
  const rows = source.filter((b) => b.group === "always-on" && b.inWindow && b.scope === "main").sort(byTokens);
  const chars = rows.reduce((s, b) => s + b.chars, 0);
  const tokens = rows.reduce((s, b) => s + b.tokens, 0);
  const pct = rows.reduce((s, b) => s + b.pctOfWindow, 0);
  const mine = pv && pv.id === data.id ? pv : null;
  const preview = needsPreview ? mine?.preview : null;
  return (
    <Panel title="Startup budget" id="startup">
      <p className="muted" data-testid="startup-basis">
        {data.startup
          ? `Sizes at the first anchor after the always-on split (turn ${data.startup.turnIndex}). Later turns can change these figures.`
          : "Current sizes. The first anchor with an always-on split has not arrived yet."}
      </p>
      {rows.length === 0 ? (
        <p className="muted">No always-on blocks yet.</p>
      ) : (
        <div className="fd-scroll-x" tabIndex={0} role="region" aria-label="Scrollable table">
          <table className="fd-table" data-testid="startup-table">
            <thead>
              <tr>
                <th>Block</th>
                <th className="r">Characters</th>
                <th className="r">Tokens</th>
                <th className="r">% of window</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.id} className="opens" data-testid="startup-row" data-block={b.id} data-chars={b.chars} onClick={() => openItem(data.id, b)}>
                  <td className="wrap">
                    <button type="button" className="linklike" onClick={(e) => { e.stopPropagation(); openItem(data.id, b); }}>{b.title}</button>
                    <TypeBadge def={typeOf(types, b.type)} />
                  </td>
                  <td className="r">
                    <Num value={fmtInt(b.chars)} p={b.provenance.chars} />
                  </td>
                  <td className="r">
                    <Num value={fmtTokens(b.tokens)} p={b.provenance.tokens} />
                  </td>
                  <td className="r">{fmtPct(b.pctOfWindow)} <Prov p={b.provenance.tokens} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="fd-total" data-testid="startup-total">
                <td>Total</td>
                <td className="r">
                  <Num value={fmtInt(chars)} p={weakestProvenance(rows.map((b) => b.provenance.chars))} />
                </td>
                <td className="r">
                  <Num value={fmtTokens(tokens)} p={weakestProvenance(rows.map((b) => b.provenance.tokens))} />
                </td>
                <td className="r">{fmtPct(pct)} <Prov p={weakestProvenance(rows.map((b) => b.provenance.tokens))} /></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {needsPreview && preview && (
        <div className="fd-preview" data-testid="startup-preview">
          <h3>Preview from an earlier session (estimated)</h3>
          <p className="fd-sub-note">
            Source session: <span data-testid="startup-preview-source">{preview.sourceTitle}</span>. This session has no always-on split yet; every value below is an estimate from that session.
          </p>
          <div className="fd-scroll-x" tabIndex={0} role="region" aria-label="Scrollable table">
            <table className="fd-table">
              <thead>
                <tr>
                  <th>Block</th>
                  <th className="r">Characters</th>
                  <th className="r">Tokens</th>
                  <th className="r">% of window</th>
                </tr>
              </thead>
              <tbody>
                {preview.blocks
                  .slice()
                  .sort(byTokens)
                  .map((b) => (
                    <tr key={b.id} data-testid="startup-preview-row" data-block={b.id}>
                      <td className="wrap">
                        <TypeBadge def={typeOf(types, b.type)} />
                        <div className="muted fd-title-cell" title={b.title}>
                          {b.title}
                        </div>
                      </td>
                      <td className="r">
                        <Num value={fmtInt(b.chars)} p="estimated" />
                      </td>
                      <td className="r">
                        <Num value={fmtTokens(b.tokens)} p="estimated" />
                      </td>
                      <td className="r">
                        <Num value={fmtPct(b.pctOfWindow)} p="estimated" />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {needsPreview && mine && !preview && (
        <p className="fd-sub-note" data-testid="startup-no-preview">
          {mine.error ? `The preview could not be loaded: ${mine.error}` : "No earlier session with the same agent and workspace to preview from."}
        </p>
      )}
    </Panel>
  );
}
