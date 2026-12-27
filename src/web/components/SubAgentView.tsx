// One sub-agent run as its own ledger (FR-14, R-9). kiro-cli writes no context figure and no credits
// for a child run, so the view has characters and estimated tokens only: no percentage of a window.
import type { JSX } from "react";
import { fmtChars, fmtCredits } from "../lib/format.js";
import { useMoment } from "../lib/moment.js";
import { open } from "../lib/nav.js";
import { useStore } from "../lib/store.js";
import { Nums, Status, Sw, titleOf, Tok } from "./common.js";

const LIST_MAX = 200;

export function SubAgentView({ id }: { id: string }): JSX.Element {
  const m = useMoment();
  const sub = useStore((s) => (s.sub?.id === id ? s.sub : undefined));
  const summary = sub?.summary ?? m.data.subLedgers.find((s) => s.subExecutionId === id);
  const blocks = sub?.blocks ?? [];
  return (
    <div data-testid="subagent-view" data-sub={id}>
      <Nums items={[
        ["Tokens", <span data-testid="subagent-tokens">{summary ? <Tok v={summary.tokens} p="estimated" /> : "–"}</span>],
        ["Characters", <span data-testid="subagent-chars">{summary ? fmtChars(summary.chars) : "–"}</span>],
        ["Blocks", <span data-testid="subagent-blocks">{summary?.blocks ?? blocks.length}</span>],
      ]} />
      <p className="hint" data-testid="subagent-note">
        kiro-cli records no context figure and no credits for a sub-agent run, so the tokens are an estimate from the characters. All sub-agent runs of this session cost {fmtCredits(m.data.credits?.delegated)} credits together.
      </p>
      <dl className="kv">
        <div><dt>Model</dt><dd data-testid="subagent-model">{summary?.model || "unknown"}</dd></div>
        <div><dt>Status</dt><dd>{summary?.status ? <Status status={summary.status} /> : "–"}</dd></div>
        <div><dt>Run id</dt><dd><code>{id}</code></dd></div>
      </dl>
      <h3>Blocks <span>in the order they came</span></h3>
      {blocks.length === 0 && <p className="hint">{sub?.summary ? "This run has no blocks." : "Loading the run…"}</p>}
      {blocks.slice(0, LIST_MAX).map((b) => (
        <button key={b.id} type="button" className="li" data-testid="subagent-row" data-block={b.id} data-chars={b.chars} onClick={() => open({ k: "sub", id, block: b.id })}>
          <span className="n"><Sw part={m.partOf(b)} />{titleOf(b, m.labelOf(b))} <span className="est">{m.labelOf(b)}</span> {b.status && b.status !== "ok" && <Status status={b.status} />}</span>
          <span className="v"><Tok v={b.tokens} p={b.provenance.tokens} /></span>
        </button>
      ))}
      {blocks.length > LIST_MAX && <p className="hint">{`The first ${LIST_MAX} of ${blocks.length}.`}</p>}
    </div>
  );
}
