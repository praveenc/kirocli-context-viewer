// The session list (FR-1). On the home page it fills the page; with a session open it opens as a
// dialog over the view. Filters live in the store, so they survive closing and opening the list.
import { useEffect, useMemo, useRef, type JSX, type KeyboardEvent, type MouseEvent } from "react";
import type { SessionHeader } from "../../core/types.js";
import { follow, go, loadSessions } from "../lib/api.js";
import { fmtAgo, fmtCredits, fmtPct } from "../lib/format.js";
import { EMPTY_BROWSE, browse, isFiltered, shortPath, startedAt, type BrowseFilters, type Since, type SortKey, type StateFilter } from "../lib/sessions.js";
import { setState, useStore } from "../lib/store.js";
import { Icon } from "./Icon.js";
import { Prov } from "./common.js";
import "./sessions.css";

const STATES: [StateFilter, string][] = [
  ["all", "All"],
  ["live", "Live"],
  ["recent", "Recent"],
  ["idle", "Idle"],
];
const SINCE: [Since, string][] = [
  ["any", "Any time"],
  ["1h", "Last hour"],
  ["24h", "Last 24 hours"],
  ["7d", "Last 7 days"],
  ["30d", "Last 30 days"],
];
const STATE_LABEL = { live: "Live", recent: "Recent", idle: "Idle" } as const;
const STATE_HINT = { live: "Kiro CLI is writing to this session now", recent: "Written in the last few minutes", idle: "Not written recently" } as const;

const fmtWhen = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function SortHead({ k, label, f, r }: { k: SortKey; label: string; f: BrowseFilters; r?: boolean }): JSX.Element {
  const on = f.sort === k;
  const set = () => setFilters({ sort: k, desc: on ? !f.desc : k !== "title" && k !== "agent" });
  return (
    <th className={r ? "r" : undefined} aria-sort={on ? (f.desc ? "descending" : "ascending") : "none"}>
      <button type="button" className="sort" onClick={set}>
        {label}
        <span aria-hidden="true" className="sort-mark">{on ? (f.desc ? "▼" : "▲") : ""}</span>
      </button>
    </th>
  );
}

function setFilters(p: Partial<BrowseFilters>): void {
  setState((s) => ({ browse: { ...s.browse, ...p } }));
}

function Row({ s, current, pick }: { s: SessionHeader; current?: string; pick: (id: string) => void }): JSX.Element {
  const stop = (e: MouseEvent) => e.stopPropagation();
  return (
    <tr className={s.id === current ? "sel" : undefined} data-session={s.id} onClick={() => pick(s.id)}>
      <td>
        <span className={`live-state ${s.live}`} title={STATE_HINT[s.live]} data-testid="session-state">
          <span className="dot" aria-hidden="true" />
          {STATE_LABEL[s.live]}
        </span>
      </td>
      <td className="when" title={new Date(startedAt(s)).toLocaleString()} data-testid="session-started">
        {fmtWhen(new Date(startedAt(s)).toISOString())}
      </td>
      <td className="when" title={new Date(s.lastActivity).toLocaleString()}>
        {fmtAgo(s.lastActivity)}
      </td>
      <td className="title-cell">
        <button type="button" className="session-link" onClick={(e) => (stop(e), pick(s.id))} title={s.title || s.id}>
          {s.title || "Untitled session"}
        </button>
        <span className="sub mono">{s.id}</span>
      </td>
      <td>
        {s.agent ? (
          <button type="button" className="agent-chip" title={`Show only ${s.agent} sessions`} onClick={(e) => (stop(e), setFilters({ agent: s.agent }))}>
            {s.agent}
          </button>
        ) : (
          <span className="muted">—</span>
        )}
      </td>
      <td className="nowrap">
        {s.model || "—"}
        {s.effort && <span className="sub">effort {s.effort}</span>}
      </td>
      <td className="folder mono" title={s.workspace}>
        {s.workspace ? shortPath(s.workspace) : "—"}
      </td>
      <td className="r nowrap">{s.contextPct === null ? <span className="muted">—</span> : <>{fmtPct(s.contextPct)} <Prov p="reported" /></>}</td>
      <td className="r nowrap">{s.credits ? <>{fmtCredits(s.credits.total)} <Prov p="reported" /></> : <span className="muted">{fmtCredits(null)}</span>}</td>
    </tr>
  );
}

export function SessionBrowser({ mode }: { mode: "page" | "dialog" }): JSX.Element {
  const sessions = useStore((s) => s.sessions);
  const err = useStore((s) => s.sessionsError);
  const current = useStore((s) => s.currentId);
  const f = useStore((s) => s.browse);
  const search = useRef<HTMLInputElement>(null);
  const b = useMemo(() => browse(sessions, f), [sessions, f]);

  useEffect(() => {
    const from = document.activeElement;
    void loadSessions();
    const t = window.setInterval(() => void loadSessions(), 3000);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && mode === "dialog") setState({ pickerOpen: false });
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
      if (e.key === "/" && !typing) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    if (mode === "dialog") search.current?.focus();
    return () => {
      window.clearInterval(t);
      window.removeEventListener("keydown", onKey);
      if (mode === "dialog" && from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
    };
  }, [mode]);

  const pick = (id: string) => {
    setState({ pickerOpen: false });
    go(id);
    follow(id);
  };
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && b.rows.length === 1) pick(b.rows[0]!.id);
  };
  const filtered = isFiltered(f);
  const clear = () => setFilters({ ...EMPTY_BROWSE, showEmpty: f.showEmpty, sort: f.sort, desc: f.desc });

  const body = (
    <section className={`sessions ${mode}`} aria-label="Sessions" data-testid="picker" role={mode === "dialog" ? "dialog" : undefined} aria-modal={mode === "dialog" ? true : undefined}>
      <div className="sessions-head">
        <h2 className="sessions-title">Sessions</h2>
        <span className="muted">on this host</span>
        <span className="spacer" />
        <span className="muted" data-testid="session-count" aria-live="polite">
          {b.rows.length === b.total ? `${b.total} sessions` : `${b.rows.length} of ${b.total} sessions`}
        </span>
        {mode === "dialog" && (
          <button type="button" className="btn small" onClick={() => setState({ pickerOpen: false })} aria-label="Close">
            <Icon name="x" />
          </button>
        )}
      </div>
      <div className="sessions-toolbar" role="search">
        <label className="search-box">
          <Icon name="search" />
          <input ref={search} type="search" value={f.q} onChange={(e) => setFilters({ q: e.target.value })} onKeyDown={onSearchKey} placeholder="Search title, id, agent, model or folder" aria-label="Search sessions" data-testid="session-search" />
          <kbd aria-hidden="true">/</kbd>
        </label>
        <select value={f.agent} onChange={(e) => setFilters({ agent: e.target.value })} aria-label="Agent" data-testid="session-agent">
          <option value="">All agents</option>
          {b.agents.map(([a, n]) => (
            <option key={a} value={a}>
              {a || "(no agent)"} ({n})
            </option>
          ))}
          {f.agent && !b.agents.some(([a]) => a === f.agent) && <option value={f.agent}>{f.agent} (0)</option>}
        </select>
        <select value={f.folder} onChange={(e) => setFilters({ folder: e.target.value })} aria-label="Folder" data-testid="session-folder" className="folder-select">
          <option value="">All folders</option>
          {b.folders.map(([w, n]) => (
            <option key={w} value={w} title={w}>
              {w ? shortPath(w) : "(no folder)"} ({n})
            </option>
          ))}
        </select>
        <select value={f.since} onChange={(e) => setFilters({ since: e.target.value as Since })} aria-label="Last activity" data-testid="session-since">
          {SINCE.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <div className="seg" role="group" aria-label="State">
          {STATES.map(([v, l]) => (
            <button key={v} type="button" className="btn small" aria-pressed={f.state === v} onClick={() => setFilters({ state: v })} data-state-filter={v}>
              {l} <span className="n">{b.states[v]}</span>
            </button>
          ))}
        </div>
        {(b.hiddenEmpty > 0 || f.showEmpty) && (
          <label className="check">
            <input type="checkbox" checked={f.showEmpty} onChange={(e) => setFilters({ showEmpty: e.target.checked })} data-testid="session-empty" />
            Show {f.showEmpty ? "" : `${b.hiddenEmpty} `}sessions with no model request
          </label>
        )}
        {filtered && (
          <button type="button" className="btn small" onClick={clear} data-testid="session-clear">
            Clear filters
          </button>
        )}
      </div>
      {err && <p className="note warn-note">{err}</p>}
      {!sessions.length && !err && <p className="empty">No Kiro CLI sessions with a trace were found. Run kiro-cli once, then this list fills in by itself.</p>}
      {sessions.length > 0 && b.rows.length === 0 && (
        <p className="empty">
          No session matches these filters.{" "}
          <button type="button" className="linklike" onClick={clear}>
            Clear filters
          </button>
        </p>
      )}
      {b.rows.length > 0 && (
        <div className="sessions-scroll">
          <table className="sessions-table">
            <thead>
              <tr>
                <th>State</th>
                <SortHead k="started" label="Started" f={f} />
                <SortHead k="updated" label="Updated" f={f} />
                <SortHead k="title" label="Session" f={f} />
                <SortHead k="agent" label="Agent" f={f} />
                <th>Model</th>
                <th>Folder</th>
                <SortHead k="context" label="Context" f={f} r />
                <SortHead k="credits" label="Credits" f={f} r />
              </tr>
            </thead>
            <tbody>
              {b.rows.map((s) => (
                <Row key={s.id} s={s} current={current} pick={pick} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
  if (mode === "page") return body;
  return (
    <div className="sessions-backdrop" onClick={(e) => e.target === e.currentTarget && setState({ pickerOpen: false })}>
      {body}
    </div>
  );
}
