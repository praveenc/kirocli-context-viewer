// Top bar: the current session, the stream state and the session credits (D-02: credits are in
// the main live view). The session picker (FR-1) opens from here.
import { useEffect, type JSX } from "react";
import { fmtAgo, fmtCredits, fmtPct } from "../lib/format.js";
import { follow, go, loadSessions } from "../lib/api.js";
import { setState, useStore } from "../lib/store.js";
import { Icon } from "./Icon.js";
import { Prov } from "./common.js";

const STREAM_LABEL: Record<string, string> = {
  idle: "No session",
  connecting: "Connecting",
  loading: "Loading",
  live: "Live",
  stale: "Stale: no data for 2 s",
};

export function StreamStatus(): JSX.Element {
  const stream = useStore((s) => s.stream);
  const progress = useStore((s) => s.progress);
  const live = useStore((s) => s.data?.header.live);
  const sessionIdle = stream === "live" && live !== "live";
  const cls = sessionIdle ? "stream-idle" : `stream-${stream}`;
  let label = STREAM_LABEL[stream] ?? stream;
  if (stream === "loading" && progress && progress.totalBytes > 0) label = `Loading ${Math.round((progress.loadedBytes / progress.totalBytes) * 100)}%`;
  if (sessionIdle) label = "Idle: the session is not writing";
  return (
    <span className={`stream-status ${cls}`} role="status" aria-live="polite" data-testid="stream-status" data-state={sessionIdle ? "idle" : stream}>
      {label}
    </span>
  );
}

export function Credits(): JSX.Element | null {
  const c = useStore((s) => s.data?.credits);
  const data = useStore((s) => s.data);
  if (!data) return null;
  const last = data.turns.at(-1);
  return (
    <div className="headline" data-testid="credits" aria-label="Credits">
      <span className="kv">
        <span className="k">Session credits</span>
        <span className="v">
          {fmtCredits(c?.total)} {c && <Prov p="reported" />}
        </span>
      </span>
      <span className="kv">
        <span className="k">Main</span>
        <span className="v">{fmtCredits(c?.main)} {c && <Prov p="reported" compact />}</span>
      </span>
      <span className="kv">
        <span className="k">Delegated</span>
        <span className="v">{fmtCredits(c?.delegated)} {c && <Prov p="reported" compact />}</span>
      </span>
      <span className="kv">
        <span className="k">Auxiliary</span>
        <span className="v">{fmtCredits(c?.auxiliary)} {c && <Prov p="reported" compact />}</span>
      </span>
      {last && (
        <span className="kv">
          <span className="k">Last turn</span>
          <span className="v">{fmtCredits(last.credits)} {last.credits !== null && <Prov p="reported" compact />}</span>
        </span>
      )}
    </div>
  );
}

export function Picker(): JSX.Element | null {
  const open = useStore((s) => s.pickerOpen);
  const sessions = useStore((s) => s.sessions);
  const err = useStore((s) => s.sessionsError);
  const current = useStore((s) => s.currentId);
  useEffect(() => {
    if (!open) return;
    void loadSessions();
    const t = window.setInterval(() => void loadSessions(), 3000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setState({ pickerOpen: false });
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  if (!open) return null;
  const pick = (id: string) => {
    setState({ pickerOpen: false });
    go(id);
    follow(id);
  };
  return (
    <div className="picker" role="dialog" aria-label="Sessions" data-testid="picker">
      <div className="panel-head">
        <h2>Sessions on this host</h2>
        <button type="button" className="btn small" onClick={() => setState({ pickerOpen: false })} aria-label="Close">
          <Icon name="x" />
        </button>
      </div>
      {err && <p className="note warn-note">{err}</p>}
      {!sessions.length && !err && <p className="empty">No Kiro CLI sessions with a trace were found.</p>}
      {sessions.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>State</th>
              <th>Session</th>
              <th>Agent</th>
              <th>Model</th>
              <th>Workspace</th>
              <th>Last activity</th>
              <th className="r">Context</th>
              <th className="r">Credits</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.id} className={s.id === current ? "sel" : undefined} data-session={s.id}>
                <td>
                  <span className={`badge ${s.live === "live" ? "ok" : ""}`}>{s.live}</span>
                </td>
                <td>
                  <button type="button" className="linklike" onClick={() => pick(s.id)}>
                    {s.title || s.id}
                  </button>
                </td>
                <td>{s.agent}</td>
                <td>
                  {s.model}
                  {s.effort && <span className="muted"> · {s.effort}</span>}
                </td>
                <td className="mono">{s.workspace}</td>
                <td>{fmtAgo(s.lastActivity)}</td>
                <td className="r">{s.contextPct === null ? "—" : <>{fmtPct(s.contextPct)} <Prov p="reported" compact /></>}</td>
                <td className="r">{s.credits ? <>{fmtCredits(s.credits.total)} <Prov p="reported" compact /></> : fmtCredits(null)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function TopBar(): JSX.Element {
  const header = useStore((s) => s.data?.header);
  const manifestError = useStore((s) => s.manifestError);
  return (
    <header className="topbar">
      <h1>Kiro CLI context viewer</h1>
      <button type="button" className="btn" onClick={() => setState((s) => ({ pickerOpen: !s.pickerOpen }))} aria-haspopup="dialog" data-testid="open-picker">
        <Icon name="list" />
        {header ? header.title || header.id : "Choose a session"}
      </button>
      {header && (
        <span className="muted" data-testid="session-meta">
          {header.agent} · {header.model}
          {header.effort && ` · effort ${header.effort}`}
        </span>
      )}
      <StreamStatus />
      <span className="spacer" />
      {manifestError && (
        <span className="badge failed" title={manifestError}>
          Manifest: {manifestError.slice(0, 60)}
        </span>
      )}
      <Credits />
    </header>
  );
}
