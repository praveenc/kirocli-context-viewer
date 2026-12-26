// A tool call and its result as one view: why it failed, its arguments, its result and the hooks
// that ran because of it.
import type { JSX } from "react";
import { isBad, outputNoun } from "../../core/ledger/consumers.js";
import { weakestProvenance } from "../../core/provenance.js";
import type { Block } from "../../core/types.js";
import { goRow } from "../lib/api.js";
import { fmtShare, fmtTokens } from "../lib/format.js";
import { useNumberStyle, useStore } from "../lib/store.js";
import { Num } from "./common.js";
import { BlockBody } from "./Content.js";
import { BlockDetails, Cost, EvictedNote, OpenRun, turnLabel } from "./InspectorParts.js";

const VERB: Record<string, string> = { failed: "Failed", denied: "Blocked", cancelled: "Cancelled" };

function Reason({ block }: { block: Block }): JSX.Element | null {
  if (!isBad(block)) return null;
  return (
    <p className="reason" data-testid="reason">
      <b>{VERB[block.status!]}:</b> {block.call?.reason ?? "Kiro CLI recorded no reason. The result below may say more."}
    </p>
  );
}

export function CallView({ sessionId, call, result, hooks, sameAs }: { sessionId: string; call: Block; result: Block | undefined; hooks: Block[]; sameAs: Block | undefined }): JSX.Element {
  useNumberStyle();
  const size = useStore((s) => s.data?.window.sizeTokens ?? 0);
  const both = result ? [call, result] : [call];
  const share = result && size > 0 ? (result.tokens / size) * 100 : 0;
  const noun = outputNoun(call.call!.tool);
  return (
    <>
      <Cost tokens={both.reduce((s, b) => s + b.tokens, 0)} p={weakestProvenance(both.map((b) => b.provenance.tokens))} detail={turnLabel(call.turnIndex, call.request)} />
      <Reason block={call} />
      <EvictedNote block={result ?? call} />
      {share > 10 && !isBad(call) && (
        <p className="tip">{`This one result is ${fmtShare(share)} of the window. ${noun === "command output" ? "Piping the command through tail or a filter would keep most of it out." : "Asking for only the lines you need would keep most of it out."}`}</p>
      )}
      {sameAs && <p className="tip" data-testid="same-content">{`The same content was already in the window from turn ${sameAs.turnIndex}.`}</p>}
      <h4>Arguments <Num value={fmtTokens(call.tokens)} p={call.provenance.tokens} unit="tokens" /></h4>
      <BlockBody sessionId={sessionId} block={call} testId="insp-arguments" />
      {result ? (
        <>
          <h4>Result <Num value={fmtTokens(result.tokens)} p={result.provenance.tokens} unit="tokens" /></h4>
          <BlockBody key={`${result.id}${result.inWindow}`} sessionId={sessionId} block={result} testId="insp-content" />
        </>
      ) : (
        <p className="muted">{call.status === "pending" ? "Running. The result has not arrived yet." : "Kiro CLI recorded no result for this call."}</p>
      )}
      <OpenRun block={call} />
      {hooks.length > 0 && (
        <>
          <h4>Hooks that ran with it</h4>
          <ul className="hook-list" data-testid="call-hooks">
            {hooks.map((h) => (
              <li key={h.id}>
                <button type="button" className="linklike" onClick={() => goRow(sessionId, "item", `hook:${h.meta.hook}`)}>{String(h.meta.hook)}</button>
                {h.meta.hookStatus !== undefined && ` ${h.meta.hookStatus}`}
              </li>
            ))}
          </ul>
          <p className="muted">The link is inferred: Kiro CLI records that a hook ran, not which call it belongs to.</p>
        </>
      )}
      <BlockDetails block={call} title="Block details: call" />
      {result && <BlockDetails block={result} title="Block details: result" />}
    </>
  );
}
