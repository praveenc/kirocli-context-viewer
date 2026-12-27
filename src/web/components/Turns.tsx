// "Which turn did it": a cumulative waterfall of the turns, or a table of turns by harness part.
import { useState, type JSX } from "react";
import { ASPECTS } from "../../core/types.js";
import { fmtCredits, fmtFull, fmtTokens, plural } from "../lib/format.js";
import { openTurn, turnName, useMoment, type TurnRow } from "../lib/moment.js";
import { open, toggle } from "../lib/nav.js";
import { PART_TIP, partColor, partFill } from "../lib/parts.js";
import { useStore } from "../lib/store.js";
import { Gly, Info, Seg, shareOf } from "./common.js";
import { Requests } from "./Requests.js";

/** The latest turns on show before "Show earlier turns". */
const TURNS = 50;

const credits = (c: number | null): string => (c === null ? "–" : fmtCredits(c));

export function ToolsLine({ n }: { n: TurnRow["tools"] }): JSX.Element {
  const tip = `Tool calls: ${n.ok} ok, ${n.failed} failed, ${n.denied} denied${n.other ? `, ${n.other} cancelled or without a result` : ""}`;
  return (
    <span className="tl" data-tip={tip} role="img" aria-label={tip}>
      <span className={n.ok ? "okc" : "z"}>✓{n.ok}</span>
      <span className={n.failed ? "ico-f" : "z"}><Gly k="failed" />{n.failed}</span>
      <span className={n.denied ? "ico-d" : "z"}><Gly k="denied" />{n.denied}</span>
    </span>
  );
}

function WaterfallRow({ t, scale, current }: { t: TurnRow; scale: number; current: boolean }): JSX.Element {
  const [open, setOpen] = useState(false);
  // After a compaction in the turn, the window holds less than the turn added.
  let x = Math.max(0, t.to - t.added);
  const fit = t.added > 0 ? (t.to - x) / t.added : 0;
  return (
    <>
      <div className={`wr${open ? " ex" : ""}${current ? " cur" : ""}`} data-testid="turn-row" data-turn={t.turn} onClick={() => setOpen(!open)}>
        <button type="button" className="tp" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
          <span className="chev" aria-hidden="true" />
          <span className="clip"><b>{t.turn ? `T${t.turn}` : "Start"}</b> <span>{t.prompt}</span></span>
        </button>
        <span className="c-trk">
          <span className="trk">
            {ASPECTS.map((p) => {
              const v = t.addedBy.get(p);
              if (!v) return null;
              const from = x;
              x += v * fit;
              return <i key={p} style={{ left: `${(from / scale) * 100}%`, width: `${((v * fit) / scale) * 100}%`, background: partColor(p) }} data-tip={`${p}: +${fmtTokens(v)}`} />;
            })}
          </span>
        </span>
        <span className="r b">+{fmtTokens(t.added)}</span>
        <span className="r c-w">{t.pct.toFixed(1)}%</span>
        <span className="r c-cr">{credits(t.credits)}</span>
        <span className="c-tl">{t.turn ? <ToolsLine n={t.tools} /> : <span className="z">baseline</span>}</span>
        <span className="c-in"><button type="button" className="btn sm" data-tip="Open this turn in the inspector" aria-label={`Inspect ${turnName(t.turn).toLowerCase()}`} onClick={(e) => { e.stopPropagation(); openTurn(t.turn); }}>Inspect</button></span>
      </div>
      {open && <Requests turn={t.turn} />}
    </>
  );
}

function Waterfall({ rows }: { rows: TurnRow[] }): JSX.Element {
  const m = useMoment();
  const focus = useStore((s) => s.focus);
  const scale = Math.max(1, ...m.steps.map((s) => s.used));
  return (
    <div data-testid="waterfall">
      <div className="wr wh">
        <span>Turn and prompt</span>
        <span className="c-trk" data-tip="Each bar starts where the window stood before the turn and grows by what the turn added, colored by part.">Cumulative growth</span>
        <span className="r" data-tip="Tokens this turn added">Added</span>
        <span className="r c-w" data-tip="Share of the window used after the turn">Window</span>
        <span className="r c-cr" data-tip="Credits the turn used">Credits</span>
        <span className="c-tl" data-tip="Tool calls: ok, failed, denied">Tools</span>
        <span className="c-in" />
      </div>
      {rows.map((t) => <WaterfallRow key={t.turn} t={t} scale={scale} current={focus?.k === "turn" && focus.turn === t.turn} />)}
    </div>
  );
}

function Matrix({ rows }: { rows: TurnRow[] }): JSX.Element {
  const m = useMoment();
  const focus = useStore((s) => s.focus);
  const cols = ASPECTS.filter((p) => (m.parts.get(p) ?? 0) > 0);
  const none = m.cells.get(-1);
  const all: (Pick<TurnRow, "turn" | "prompt" | "credits"> & { sub: string })[] = rows.map((t) => {
    const calls = t.tools.ok + t.tools.failed + t.tools.denied + t.tools.other;
    return { ...t, sub: t.turn ? `${plural(t.requests, "request")}, ${calls ? plural(calls, "tool call") : "no calls"}` : "Loaded before turn 1" };
  });
  if (none) all.push({ turn: -1, prompt: "Tokens that kiro-cli does not tie to a turn", credits: null, sub: "" });
  const max = Math.max(1, ...[...m.cells.values()].flatMap((r) => [...r.values()].map((c) => c.tokens)));
  const total = m.rows.reduce((s, t) => s + (t.credits ?? 0), 0);
  return (
    <div className="mx" tabIndex={0} role="region" aria-label="Turns by harness part">
      <table className="m" data-testid="matrix">
        <thead>
          <tr>
            <th className="rh">Turn and prompt</th>
            {cols.map((p) => (
              <th key={p}>
                <button type="button" className={focus?.k === "part" && focus.part === p ? "on" : undefined} data-tip={`${PART_TIP[p]} Click to filter.`} onClick={() => toggle({ k: "part", part: p })}>
                  <i style={{ background: partColor(p) }} aria-hidden="true" />{p}
                </button>
              </th>
            ))}
            <th className="t">Total</th>
            <th className="t">Credits</th>
          </tr>
        </thead>
        <tbody>
          {all.map((t) => {
            const row = m.cells.get(t.turn);
            const sum = [...(row?.values() ?? [])].reduce((s, c) => s + c.tokens, 0);
            const cells = [...(row?.values() ?? [])];
            const bad = { failed: cells.reduce((s, c) => s + c.failed, 0), denied: cells.reduce((s, c) => s + c.denied, 0) };
            const current = focus?.k === "turn" && focus.turn === t.turn;
            return (
              <tr key={t.turn} className={current ? "cur" : undefined} data-turn={t.turn}>
                <th scope="row" className="rh">
                  <button type="button" onClick={() => toggle({ k: "turn", turn: t.turn })} data-tip={t.prompt}>
                    <b>{turnName(t.turn)}</b>
                    <span className="p">{t.prompt}</span>
                    <span className="s">{t.sub}{(["failed", "denied"] as const).map((k) => bad[k] > 0 && <span key={k} className={k === "failed" ? "ico-f" : "ico-d"}> <Gly k={k} />{bad[k]} {k}</span>)}</span>
                  </button>
                </th>
                {cols.map((p) => {
                  const c = row?.get(p);
                  if (!c || c.tokens <= 0) return <td key={p} className="z" aria-label="nothing">·</td>;
                  const off = focus && (focus.k === "part" ? focus.part !== p : focus.turn !== t.turn);
                  const mark = c.failed ? "failed" : c.denied ? "denied" : undefined;
                  return (
                    <td key={p}>
                      <button type="button" className="c" style={partFill(p, (0.18 + 0.82 * Math.sqrt(c.tokens / max)) * (off ? 0.25 : 1))} data-part={p}
                        data-tip={`${turnName(t.turn)}, ${p}: ${fmtFull(c.tokens)} tokens in ${plural(c.blocks.length, "block")}${c.failed ? `, ${c.failed} failed` : ""}${c.denied ? `, ${c.denied} denied` : ""}`}
                        onClick={() => open({ k: "cell", turn: t.turn, part: p }, { k: "turn", turn: t.turn })}>
                        {fmtTokens(c.tokens)}
                        {mark && <span className="mk"><Gly k={mark} title={mark} /></span>}
                      </button>
                    </td>
                  );
                })}
                <td className="t">{fmtTokens(sum)}<small>{shareOf(sum, m.step.used)}</small></td>
                <td className="cr">{credits(t.credits)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="rh">Session</th>
            {cols.map((p) => <td key={p}>{fmtTokens(m.parts.get(p) ?? 0)}</td>)}
            <td className="t">{fmtTokens(m.step.used)}</td>
            <td className="cr">{fmtCredits(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

const VIEWS = [{ id: "waterfall", label: "Cumulative waterfall" }, { id: "matrix", label: "Turn × part" }] as const;

export function Turns(): JSX.Element {
  const m = useMoment();
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("waterfall");
  const [all, setAll] = useState(false);
  const hidden = all ? 0 : Math.max(0, m.rows.length - 1 - TURNS);
  const rows = hidden ? [m.rows[0]!, ...m.rows.slice(1 + hidden)] : m.rows;
  return (
    <section className="card" aria-labelledby="h-turns" data-testid="turns">
      <div className="hd">
        <h2 id="h-turns">Which turn did it</h2>
        <Info label="About this panel" tip="Click a turn to see its requests and its tool calls. Click an item, or Inspect, to open it in the inspector." />
        <span className="sp" />
        <Seg label="View" value={view} options={VIEWS} onChange={setView} />
      </div>
      {hidden > 0 && <button type="button" className="btn sm" onClick={() => setAll(true)}>{`Show ${plural(hidden, "earlier turn")}`}</button>}
      {view === "waterfall" ? <Waterfall rows={rows} /> : <Matrix rows={rows} />}
    </section>
  );
}
