// The block filters (FR-6). All filter state lives in state.filters, so the window bar's legend
// and the largest-consumers panel can set the same filters.
import type { JSX } from "react";
import { GROUP_LABEL, STATUS_LABEL } from "../lib/format.js";
import { EMPTY_FILTERS, getState, setState, typeOf, useStore, type Filters as FilterState } from "../lib/store.js";

function patch(p: Partial<FilterState>): void {
  setState({ filters: { ...getState().filters, ...p } });
}

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

interface PickProps<T extends string | number> {
  name: string;
  label: string;
  options: { value: T; label: string }[];
  selected: T[];
  onChange: (next: T[]) => void;
}

/** A multi-select: a native disclosure holding one checkbox per option. */
function MultiPick<T extends string | number>({ name, label, options, selected, onChange }: PickProps<T>): JSX.Element {
  return (
    <details className="pick" data-testid={`filter-${name}`}>
      <summary>
        {label}
        {selected.length > 0 && <span className="pick-n"> ({selected.length})</span>}
      </summary>
      <div className="pick-list" role="group" aria-label={label}>
        {options.length === 0 && <span className="muted">No options</span>}
        {options.map((o) => (
          <label key={String(o.value)}>
            <input type="checkbox" data-value={String(o.value)} checked={selected.includes(o.value)} onChange={() => onChange(toggle(selected, o.value))} />
            {o.label}
          </label>
        ))}
      </div>
    </details>
  );
}

export const STATUS_OPTIONS = ["ok", "failed", "denied", "cancelled", "missing", "pending", "none"];

export function scopeLabel(agent: string, id: string): string {
  return `${agent} (…${id.slice(-4)})`;
}

export function Filters({ shown, total }: { shown: number; total: number }): JSX.Element {
  const f = useStore((s) => s.filters);
  const data = useStore((s) => s.data);
  const types = useStore((s) => s.types);
  const used = new Set<string>(f.types);
  const groups = new Set<string>(f.groups);
  for (const b of data?.blocks ?? []) {
    used.add(b.type);
    groups.add(b.group);
  }
  const typeOptions = [...used].map((id) => ({ value: id, label: typeOf(types, id).label })).sort((a, b) => (a.label < b.label ? -1 : 1));
  const groupOptions = [...groups].map((g) => ({ value: g, label: GROUP_LABEL[g] ?? g }));
  const statusOptions = STATUS_OPTIONS.map((s) => ({ value: s, label: s === "none" ? "No status" : (STATUS_LABEL[s] ?? s) }));
  const turnOptions = (data?.turns ?? []).map((t) => ({ value: t.index, label: `Turn ${t.index}` }));
  const scope = f.scopes.length === 1 ? f.scopes[0]! : "";
  const active = f.types.length + f.groups.length + f.statuses.length + f.turns.length + f.scopes.length > 0 || f.text !== "" || f.showEvicted;

  return (
    <div className="filters" role="search" aria-label="Block filters">
      <MultiPick name="type" label="Type" options={typeOptions} selected={f.types} onChange={(types) => patch({ types })} />
      <MultiPick name="group" label="Group" options={groupOptions} selected={f.groups} onChange={(groups) => patch({ groups })} />
      <MultiPick name="status" label="Status" options={statusOptions} selected={f.statuses} onChange={(statuses) => patch({ statuses })} />
      <MultiPick name="turn" label="Turn" options={turnOptions} selected={f.turns} onChange={(turns) => patch({ turns })} />
      <label>
        Scope
        <select data-testid="filter-scope" value={scope} onChange={(e) => patch({ scopes: e.target.value ? [e.target.value] : [] })}>
          <option value="">All scopes</option>
          <option value="main">Main session</option>
          {(data?.subLedgers ?? []).map((s) => (
            <option key={s.subExecutionId} value={s.subExecutionId}>
              {scopeLabel(s.agent, s.subExecutionId)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Title
        <input type="search" data-testid="filter-text" placeholder="Search titles" value={f.text} onChange={(e) => patch({ text: e.target.value })} />
      </label>
      <label>
        <input type="checkbox" data-testid="filter-evicted" checked={f.showEvicted} onChange={(e) => patch({ showEvicted: e.target.checked })} />
        Show evicted
      </label>
      <button type="button" className="btn small" disabled={!active} onClick={() => setState({ filters: EMPTY_FILTERS })}>
        Clear filters
      </button>
      <span className="muted" data-testid="filter-summary" role="status">
        {shown} of {total} blocks
      </span>
    </div>
  );
}
