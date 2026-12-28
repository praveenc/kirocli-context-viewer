// The five figures: what stands out, and the way in to each of them.
import type { JSX, ReactNode } from "react";
import { fmtCredits, fmtShare, fmtTokens, plural } from "../lib/format.js";
import { openBlock, openRequest, useMoment } from "../lib/moment.js";
import { close, clearFilter, open } from "../lib/nav.js";
import { useStore } from "../lib/store.js";
import { Gly, shareOf, shortName } from "./common.js";

function Figure({ id, label, tip, detail, bad, onClick, children }: { id: string; label: string; tip: string; detail: ReactNode; bad?: boolean; onClick: () => void; children: ReactNode }): JSX.Element {
  const on = useStore((s) => s.sel?.k === "figure" && s.sel.id === id);
  return (
    <button type="button" className={on ? "kpi on" : "kpi"} onClick={onClick} data-tip={tip} data-testid={`figure-${id}`}>
      <span className="l">{label}</span>
      <span className={bad ? "v bad" : "v"}>{children}</span>
      <span className="d">{detail}</span>
    </button>
  );
}

export function Figures(): JSX.Element {
  const m = useMoment();
  const { step, steps, r, data } = m;
  const size = data.window.sizeTokens;
  const turns = m.rows.filter((t) => t.turn > 0);
  const recent = turns.slice(-3);
  const rate = recent.length ? recent.reduce((s, t) => s + t.added, 0) / recent.length : 0;
  const left = rate > 0 && size > 0 ? Math.floor(Math.max(0, size - step.used) / rate) : undefined;

  const jump = steps.slice(1, r + 1).reduce((a, s) => (s.added > (a?.added ?? 0) ? s : a), undefined as (typeof steps)[number] | undefined);
  const top = jump && m.top.get(jump.request);

  const unusedTokens = m.unused.reduce((s, u) => s + u.tokens, 0);
  const unusedCount = m.unused.reduce((s, u) => s + u.items.reduce((n, c) => n + c.count, 0), 0);
  const count = (st: string): number => m.bad.filter((b) => b.status === st).length;

  const c = data.credits;
  const costly = turns.reduce((a, t) => ((t.credits ?? 0) > (a?.credits ?? 0) ? t : a), undefined as (typeof turns)[number] | undefined);
  const credits = m.latest ? c?.total : turns.some((t) => t.credits !== null) ? turns.reduce((s, t) => s + (t.credits ?? 0), 0) : undefined;

  return (
    <div className="kpis" data-testid="figures">
      <Figure id="used" label="Context used" onClick={() => (clearFilter(), close())}
        tip={`Tokens in the window now.${rate > 0 ? ` Turns left assumes that each turn adds what the last ${recent.length === 1 ? "one" : recent.length} did on average (${fmtTokens(rate)}).` : ""} Click to clear the selection.`}
        detail={<>{step.estimated && r > 0 && "~"}{fmtTokens(step.used)} of {fmtTokens(size)}{left !== undefined && ` · ~${plural(left, "turn")} left`}</>}>
        {step.pct.toFixed(1)}<small>%</small>
      </Figure>
      <Figure id="jump" label="Biggest jump" tip="The one request that added the most tokens. Opens its largest block."
        onClick={() => (top ? openBlock(m, top) : jump && openRequest(m, jump.request))}
        detail={jump ? <>Request {jump.request}, turn {jump.turn}{top && ` · ${shortName(top, m.labelOf(top), 30)}`}</> : "No request yet"}>
        {jump ? `+${fmtTokens(jump.added)}` : "–"}
      </Figure>
      <Figure id="unused" label="Loaded, never used" tip={`Sent with the requests, but this session never called or loaded it. kiro-cli does not name its built-in tools, so they do not count here.${data.window.hasBreakdown ? "" : " This session has no context breakdown, so MCP schemas and the skill index were not checked."}`}
        onClick={() => open({ k: "figure", id: "unused" }, null)}
        detail={unusedCount ? `${plural(unusedCount, "tool or skill", "tools and skills")} · ${shareOf(unusedTokens, step.used)} of used` : "Nothing found"}>
        {fmtTokens(unusedTokens)}
      </Figure>
      <Figure id="failed" label="Failed or denied" bad={m.bad.length > 0} tip="Tool calls that failed or were denied. Their text still takes space in the window."
        onClick={() => open({ k: "figure", id: "failed" }, null)}
        detail={m.bad.length ? <>{(["failed", "denied"] as const).map((k) => count(k) > 0 && <span key={k} className={k === "failed" ? "ico-f" : "ico-d"}><Gly k={k} />{count(k)} {k} </span>)}· {fmtTokens(m.badTokens)} tokens</> : "Nothing failed"}>
        {m.bad.length}
      </Figure>
      <Figure id="credits" label="Credits" tip={c ? `Main ${fmtCredits(c.main)}, delegated ${fmtCredits(c.delegated)}, auxiliary ${fmtCredits(c.auxiliary)}.` : "kiro-cli has not written credits yet."}
        onClick={() => open({ k: "figure", id: "credits" }, null)}
        detail={costly ? `Turn ${costly.turn} cost the most (${fmtCredits(costly.credits)})` : "No turn has credits yet"}>
        {credits === undefined ? "–" : fmtCredits(credits)}
      </Figure>
    </div>
  );
}

/** Shares for a summary line, largest first. */
export const topShares = (parts: Map<string, number>, used: number, n: number): string =>
  [...parts].sort((a, b) => b[1] - a[1]).slice(0, n).map(([p, v]) => `${p} ${fmtShare(used > 0 ? (v / used) * 100 : 0)}`).join(", ");
