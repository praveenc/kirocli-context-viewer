// The header: which session this is, whether it is live, and the controls of the whole page.
import { useEffect, useReducer, useRef, type JSX } from "react";
import { goHome } from "../lib/api.js";
import { fmtAgo, fmtCredits, fmtWhen, plural, type NumberStyle } from "../lib/format.js";
import { turnName } from "../lib/moment.js";
import { reset } from "../lib/nav.js";
import { startedAt } from "../lib/sessions.js";
import { chooseNumberStyle, chooseTheme, setState, useStore, type SessionData, type Theme } from "../lib/store.js";
import { Seg } from "./common.js";
import { ModelIcon } from "./ModelIcon.js";

const STREAM_LABEL: Record<string, string> = {
  idle: "No session",
  connecting: "Connecting",
  loading: "Loading",
  live: "Live",
  stale: "Stale: no data for 2 s",
  missing: "Session not found",
};

function StreamStatus(): JSX.Element {
  const stream = useStore((s) => s.stream);
  const progress = useStore((s) => s.progress);
  const live = useStore((s) => s.data?.header.live);
  const updated = useStore((s) => s.data?.updatedAt);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const t = window.setInterval(tick, 1000);
    return () => window.clearInterval(t);
  }, []);
  const state = stream === "live" && live !== "live" ? "idle" : stream;
  let label = state === "idle" ? "Idle" : (STREAM_LABEL[stream] ?? stream);
  if (stream === "loading" && progress && progress.totalBytes > 0) label = `Loading ${Math.round((progress.loadedBytes / progress.totalBytes) * 100)}%`;
  return (
    <span className="live" data-state={state} data-tip={state === "live" ? "The page follows the session while Kiro CLI writes it" : state === "idle" ? "The session is not writing" : undefined}>
      <i aria-hidden="true" />
      <span role="status" data-testid="stream-status" data-state={state}>{label}</span>
      {updated !== undefined && (state === "live" || state === "idle") && <span>· {fmtAgo(new Date(updated).toISOString())}</span>}
    </span>
  );
}

function Meta({ data }: { data: SessionData }): JSX.Element {
  const h = data.header;
  const compactions = data.activity.filter((a) => a.kind === "compaction").length;
  const c = data.credits;
  return (
    <div className="meta" data-testid="session-meta">
      <span><span className="pill">
        <ModelIcon model={h.model} />
        <b>{h.model || "unknown model"}</b>
        {h.effort && <span data-tip="Reasoning effort set for this session">· {h.effort}</span>}
      </span></span>
      {h.agent && <span data-tip="Agent configuration of this session">Agent <code>{h.agent}</code></span>}
      <span data-tip={new Date(startedAt(h)).toLocaleString()}>Started {fmtWhen(startedAt(h))}</span>
      <span>{plural(data.turns.length, "turn")}, {plural(data.usage.length, "request")}</span>
      <span data-testid="top-credits" data-tip={c ? `Main ${fmtCredits(c.main)}, delegated ${fmtCredits(c.delegated)}, auxiliary ${fmtCredits(c.auxiliary)}. Reported by kiro-cli.` : "kiro-cli has not written credits yet"}>{c ? `${fmtCredits(c.total)} credits` : "credits unknown"}</span>
      {compactions > 0 && <span data-tip="Times the window was summarized to make room">{plural(compactions, "compaction")}</span>}
      <span data-tip="Session id"><code>{h.id}</code></span>
    </div>
  );
}

function Reset(): JSX.Element {
  const focus = useStore((s) => s.focus);
  const sel = useStore((s) => s.sel);
  const replay = useStore((s) => s.replay);
  const on: string[] = [];
  if (focus?.k === "part") on.push(`part: ${focus.part}`);
  if (focus?.k === "turn") on.push(turnName(focus.turn).toLowerCase());
  if (sel?.k === "cell") on.push(`${sel.part} in ${turnName(sel.turn).toLowerCase()}`);
  if (replay !== undefined) on.push(`as of request ${replay}`);
  return (
    <button type="button" className="btn reset" disabled={!on.length} onClick={reset} data-testid="reset" data-tip={on.length ? `Clears ${on.join(", ")}` : undefined}>
      Reset filters{on.length > 0 && <b>{on.length}</b>}
    </button>
  );
}

const THEMES: { id: Theme; label: string; tip: string }[] = [
  { id: "auto", label: "Auto", tip: "Follow the system setting" },
  { id: "light", label: "Light", tip: "Light" },
  { id: "dark", label: "Dark", tip: "Dark" },
];
const NUMBERS: { id: NumberStyle; label: string; tip: string }[] = [
  { id: "full", label: "1,234", tip: "Show every digit" },
  { id: "short", label: "1.2k", tip: "Show short numbers" },
];

export function TopBar(): JSX.Element {
  const data = useStore((s) => s.data);
  const current = useStore((s) => s.currentId);
  const manifestError = useStore((s) => s.manifestError);
  const theme = useStore((s) => s.theme);
  const numbers = useStore((s) => s.numberStyle);
  const ref = useRef<HTMLElement>(null);
  // The inspector starts below the header, so the controls stay in reach.
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty("--hh", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const brand = <><span className="logo" aria-hidden="true">kcv</span>Kiro context viewer</>;
  return (
    <header className="top" ref={ref}>
      <div className="wrap">
        <div className="ttl">
          <div className="r1">
            {current ? <button type="button" className="brand" onClick={goHome} data-tip="Back to all sessions" data-testid="home">{brand}</button> : <h1 className="brand">{brand}</h1>}
            {current && <h1>{data ? data.header.title || "Untitled session" : "Session"}</h1>}
            {current && <StreamStatus />}
          </div>
          {data && <Meta data={data} />}
        </div>
        <div className="ctl">
          {manifestError && <span className="hint" data-testid="manifest-error" data-tip={manifestError}>Manifest: {manifestError.slice(0, 60)}</span>}
          {current && <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setState((s) => ({ pickerOpen: !s.pickerOpen }))} data-testid="open-picker" data-tip="Choose another session">Sessions</button>}
          <Seg label="Color theme" value={theme} options={THEMES} onChange={chooseTheme} testId="theme" />
          {data && <Reset />}
          {data && <Seg label="Number style" value={numbers} options={NUMBERS} onChange={chooseNumberStyle} testId="number-style" />}
        </div>
      </div>
    </header>
  );
}
