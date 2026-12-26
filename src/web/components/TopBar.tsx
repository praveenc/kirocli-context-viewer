// Top bar: the current session, the stream state and the session credits (D-02). The session picker (FR-1) opens from here.
import type { JSX } from "react";
import { fmtCredits } from "../lib/format.js";
import { setState, useStore } from "../lib/store.js";
import { goHome } from "../lib/api.js";
import { Icon } from "./Icon.js";
import { Prov } from "./common.js";

const STREAM_LABEL: Record<string, string> = {
  idle: "No session",
  connecting: "Connecting",
  loading: "Loading",
  live: "Live",
  stale: "Stale: no data for 2 s",
};

function StreamStatus(): JSX.Element {
  const stream = useStore((s) => s.stream);
  const progress = useStore((s) => s.progress);
  const live = useStore((s) => s.data?.header.live);
  const sessionIdle = stream === "live" && live !== "live";
  const cls = sessionIdle ? "stream-idle" : `stream-${stream}`;
  let label = STREAM_LABEL[stream] ?? stream;
  if (stream === "loading" && progress && progress.totalBytes > 0) label = `Loading ${Math.round((progress.loadedBytes / progress.totalBytes) * 100)}%`;
  if (sessionIdle) label = "Idle";
  return (
    <span className={`stream-status ${cls}`} role="status" aria-live="polite" data-testid="stream-status" data-state={sessionIdle ? "idle" : stream} title={sessionIdle ? "The session is not writing" : undefined}>
      {label}
    </span>
  );
}

/** The credits so far and of the last turn. The split is under Details, Turns and credits. */
function TopCredits(): JSX.Element | null {
  const data = useStore((s) => s.data);
  if (!data) return null;
  const last = data.turns.at(-1);
  return (
    <span className="top-credits" data-testid="top-credits">
      <b>{fmtCredits(data.credits?.total)}</b> credits
      {last && last.credits !== null && `, ${fmtCredits(last.credits)} last turn`}
      {data.credits && <Prov p="reported" />}
    </span>
  );
}

/** The viewer version and the Kiro CLI version it was checked with (plan.md risk table, #49). */
function VersionNote(): JSX.Element | null {
  const viewer = useStore((s) => s.viewerVersion);
  const checked = useStore((s) => s.checkedKiroCli);
  if (!viewer) return null;
  return (
    <span className="muted version-note" data-testid="viewer-version" title="After a Kiro CLI upgrade, run `kcv doctor` to check the session format.">
      kcv {viewer}
      {checked && <> · checked with Kiro CLI {checked}</>}
    </span>
  );
}

export function TopBar(): JSX.Element {
  const header = useStore((s) => s.data?.header);
  const manifestError = useStore((s) => s.manifestError);
  const current = useStore((s) => s.currentId);
  return (
    <header className="topbar">
      <h1>
        {current ? (
          <button type="button" className="home" onClick={goHome} title="Back to all sessions" data-testid="home">
            <Icon name="home" />
            Kiro CLI context viewer
          </button>
        ) : (
          <span className="home">
            <Icon name="home" />
            Kiro CLI context viewer
          </span>
        )}
      </h1>
      <VersionNote />
      {current && (
        <button type="button" className="btn" onClick={() => setState((s) => ({ pickerOpen: !s.pickerOpen }))} aria-haspopup="dialog" data-testid="open-picker" title="Choose another session">
          <Icon name="list" />
          {header ? header.title || header.id : "Sessions"}
        </button>
      )}
      {header && (
        <span className="muted" data-testid="session-meta">
          {header.agent} · {header.model}
          {header.effort && ` · effort ${header.effort}`}
        </span>
      )}
      {current && <StreamStatus />}
      <span className="spacer" />
      {manifestError && (
        <span className="badge failed" title={manifestError}>
          Manifest: {manifestError.slice(0, 60)}
        </span>
      )}
      <TopCredits />
      {header && (
        <button type="button" className="btn strong" aria-haspopup="dialog" onClick={() => setState({ drawer: "startup" })} data-testid="open-details">
          Details
        </button>
      )}
    </header>
  );
}
