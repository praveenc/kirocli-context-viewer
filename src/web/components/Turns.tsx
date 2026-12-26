// Turns (FR-12, D-02): one row per turn, oldest first, with credits, model, effort, agent,
// requests and the tool outcomes. A row shows a switch where the model or agent changed.
import type { JSX } from "react";
import type { Marker, TurnSummary } from "../../core/types.js";
import { fmtCredits, fmtMs, fmtPct } from "../lib/format.js";
import { useStore } from "../lib/store.js";
import { Panel, Prov } from "./common.js";
import "./feed.css";

function Row({ t, effort, switches }: { t: TurnSummary; effort: string; switches: Marker[] }): JSX.Element {
  const model = switches.find((m) => m.kind === "model");
  const agent = switches.find((m) => m.kind === "agent");
  return (
    <tr data-testid="turn-row" data-turn={t.index} data-live={t.live ? "true" : undefined}>
      <td className="num-cell" data-col="index">
        {t.index}
        {t.live && (
          <>
            {" "}
            <span className="badge pending" data-testid="turn-running">
              running
            </span>
          </>
        )}
      </td>
      <td className="wrap" data-col="model">
        {t.model}
        {model && (
          <span className="badge pending fd-switch" data-testid="turn-switch" data-kind="model" title={`Model changed from ${model.from} to ${model.to}`}>
            model switch from {model.from}
          </span>
        )}
      </td>
      <td data-col="effort">{effort || "—"}</td>
      <td className="wrap" data-col="agent">
        {t.agent}
        {agent && (
          <span className="badge pending fd-switch" data-testid="turn-switch" data-kind="agent" title={`Agent changed from ${agent.from} to ${agent.to}`}>
            agent switch from {agent.from}
          </span>
        )}
      </td>
      <td className="num-cell" data-col="requests">
        {t.requests} <Prov p={t.requestsProvenance} />
      </td>
      <td className="num-cell" data-col="credits" title={t.credits === null ? "kiro-cli wrote no credit figure for this turn" : undefined}>
        <span className={t.credits === null ? "unknown" : undefined}>{fmtCredits(t.credits)}</span>
        {t.credits !== null && <> <Prov p="reported" /></>}
      </td>
      <td className="num-cell" data-col="context">
        {t.contextPct === null ? "unknown" : <>{fmtPct(t.contextPct)} <Prov p="reported" /></>}
      </td>
      <td className="num-cell" data-col="approval">
        {fmtMs(t.approvalWaitMs)} <Prov p="derived" />
      </td>
      <td data-col="tools" title="Tool calls: pass, fail, denied">
        {t.tools.ok} pass · {t.tools.failed} fail · {t.tools.denied} denied
      </td>
      <td data-col="stop">{t.stopReason ?? "—"}</td>
    </tr>
  );
}

/** The credits of the session, split the way Kiro CLI records them (D-02). */
export function CreditSplit(): JSX.Element | null {
  const data = useStore((s) => s.data);
  if (!data) return null;
  const c = data.credits;
  const last = data.turns.at(-1);
  const rows: [string, number | null | undefined][] = [["Session credits", c?.total], ["Main", c?.main], ["Delegated", c?.delegated], ["Auxiliary", c?.auxiliary], ["Last turn", last?.credits]];
  return (
    <div className="headline" data-testid="credits" role="group" aria-label="Credits">
      {rows.map(([k, v]) => (
        <span className="kv" key={k}>
          <span className="k">{k}</span>
          <span className="v">{fmtCredits(v)} {v !== null && v !== undefined && <Prov p="reported" />}</span>
        </span>
      ))}
    </div>
  );
}

export function Turns(): JSX.Element | null {
  const data = useStore((s) => s.data);
  if (!data) return null;
  const effort = data.header.effort;
  return (
    <Panel title="Turns" id="turns" actions={<span className="muted">oldest first</span>}>
      {data.turns.length === 0 ? (
        <p className="muted">No turns yet.</p>
      ) : (
        <div className="fd-scroll-x" tabIndex={0} role="region" aria-label="Scrollable table">
          <table className="fd-table fd-turns" data-testid="turns-table">
            <thead>
              <tr>
                <th className="num-cell">Turn</th>
                <th>Model</th>
                <th>Effort</th>
                <th>Agent</th>
                <th className="num-cell">Requests</th>
                <th className="num-cell">Credits</th>
                <th className="num-cell">Context at end</th>
                <th className="num-cell">Approval wait</th>
                <th>Tools</th>
                <th>Stop</th>
              </tr>
            </thead>
            <tbody>
              {data.turns.map((t) => (
                <Row key={t.index} t={t} effort={effort} switches={data.markers.filter((m) => m.turnIndex === t.index)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
