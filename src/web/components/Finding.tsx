// The first thing a user reads: one sentence that names the biggest cost, then four figures.
import { useMemo, type JSX, type ReactNode } from "react";
import { biggestJump, columnsOf, GROUPS, topBlocks } from "../lib/chart.js";
import { failuresOf, findingOf, startupTokens } from "../lib/finding.js";
import { fmtPct, fmtShare, fmtTokens } from "../lib/format.js";
import { go } from "../lib/api.js";
import { setState, useNumberStyle, useStore, type SessionData } from "../lib/store.js";
import { Num } from "./common.js";
import "./dashboard.css";

function Figure({ id, label, value, bad, detail, onClick, children }: { id: string; label: string; value: ReactNode; bad?: boolean; detail: ReactNode; onClick: () => void; children?: ReactNode }): JSX.Element {
  return (
    <button type="button" className="figure" data-testid={`figure-${id}`} onClick={onClick}>
      <span className="figure-label">{label}</span>
      <span className={bad ? "figure-value bad" : "figure-value"}>{value}</span>
      <span className="figure-detail">{detail}</span>
      {children}
    </button>
  );
}

/** Bring the ranked list into view after a figure narrowed it. */
function showList(): void {
  const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById("consumers")?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "nearest" });
}

function Body({ data }: { data: SessionData }): JSX.Element {
  const unit = useNumberStyle();
  const { window: w, blocks, usage } = data;
  // The sentences hold token counts, so they follow the unit.
  const finding = useMemo(() => findingOf(data), [data, unit]);
  const failures = useMemo(() => failuresOf(blocks), [blocks]);
  const jump = useMemo(() => biggestJump(columnsOf(usage, w)), [usage, w]);
  const top = useMemo(() => (jump ? topBlocks(blocks).get(jump.request) : undefined), [blocks, jump]);
  const size = w.sizeTokens || 1;
  const startup = startupTokens(data);
  const topName = top ? (top.call ? `${top.call.tool} ${top.call.target}` : top.title) : "";
  return (
    <>
      <h2 className="finding" data-testid="finding">{finding.headline}</h2>
      {finding.detail && <p className="finding-detail" data-testid="finding-detail">{finding.detail}</p>}
      <div className="figures">
        <Figure
          id="window"
          label="Window used"
          value={<Num value={fmtShare(w.usagePercentage)} p={w.usageKnown ? "reported" : "estimated"} />}
          detail={`${fmtTokens(w.usedTokens)} of ${fmtTokens(w.sizeTokens)} tokens`}
          onClick={() => {
            setState({ sel: undefined });
            showList();
          }}
        >
          <span className="meter" title={fmtPct(w.usagePercentage)}>
            {GROUPS.map((g) => (
              <span key={g} data-group={g} style={{ width: `${(w.groups[g] / size) * 100}%` }} />
            ))}
          </span>
        </Figure>
        <Figure
          id="jump"
          label="Biggest jump"
          value={jump ? <>{`+${fmtTokens(jump.added)}`}<span className="num-unit"> tokens</span></> : "None yet"}
          bad={Boolean(jump)}
          detail={jump ? <>In one request, turn {jump.turn}{topName && <>: <code>{topName}</code></>}</> : "The first request has not ended"}
          onClick={() => {
            if (!jump) return;
            setState({ sel: { k: "turn", turn: jump.turn } });
            if (top) go(data.id, top.id);
          }}
        />
        <Figure
          id="failures"
          label="Failed or blocked calls"
          value={failures.calls}
          bad={failures.calls > 0}
          detail={failures.calls ? <>About {fmtTokens(failures.tokens)} tokens wasted{failures.toolCalls > 1 && <>, {failures.toolCalls} by <code>{failures.tool}</code></>}</> : "Nothing has failed"}
          onClick={() => {
            // By item, each row is one failed call or one tool's failures, with its fix hint.
            setState(failures.calls ? { sel: { k: "failed" }, mode: "item" } : { sel: undefined });
            showList();
          }}
        />
        <Figure
          id="startup"
          label="Startup size"
          value={<Num value={fmtTokens(startup)} p="estimated" unit="tokens" />}
          detail={`Loaded before the first prompt, ${fmtShare((startup / size) * 100)} of the window`}
          onClick={() => setState({ drawer: "startup" })}
        />
      </div>
    </>
  );
}

export function Finding(): JSX.Element | null {
  const data = useStore((s) => s.data);
  return data ? <Body data={data} /> : null;
}
