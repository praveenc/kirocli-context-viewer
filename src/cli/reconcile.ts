// kcv doctor, part 2: reconciliation of the viewer's counts with kiro-cli's breakdowns (R-11)
// and a check of the R-4 always-on formula over real sessions. Numbers only.
import type { Event } from "../core/adapter/events.js";
import { BUILTIN } from "../core/manifest/index.js";
import { createLedger, reduce, view } from "../core/ledger/ledger.js";
import { readSessionMeta } from "../core/ledger/load.js";
import { nodeFs, type FsPort } from "../core/store/fsport.js";
import { CATEGORY_IDS } from "../core/types.js";
import { runDoctor, type CategoryResidual, type DoctorReport, type Reconciliation } from "./doctor.js";

interface Acc {
  breakdowns: number;
  reported: number;
  counted: number;
  over: number;
  absSum: number;
}

export function addReconciliation(home: string, o: { fs?: FsPort; limit?: number; now?: number } = {}): DoctorReport {
  const fs = o.fs ?? nodeFs;
  const acc = new Map<string, Acc>(CATEGORY_IDS.map((c) => [c, { breakdowns: 0, reported: 0, counted: 0, over: 0, absSum: 0 }]));
  const r4: number[] = [];
  const sub = new Map<string, { reported: number; all: number; current: number; earlier: number }>();
  const addSub = (k: string, rep: number, all: number, cur: number) => {
    const e = sub.get(k) ?? { reported: 0, all: 0, current: 0, earlier: 0 };
    e.reported += rep;
    e.all += all;
    e.current += cur;
    e.earlier += all - cur;
    sub.set(k, e);
  };
  const SUB_TYPES: Record<string, [string, string, string[]]> = {
    user: ["history", "userChars", ["user.prompt", "user.synthetic"]],
    assistant: ["history", "assistantChars", ["assistant.response"]],
    thinking: ["history", "thinkingChars", ["assistant.reasoning"]],
    summary: ["history", "compactionSummaryChars", ["compaction.summary"]],
    inbound: ["history", "inboundMessageChars", []],
    toolInput: ["toolIO", "inputChars", ["tool.call"]],
    toolOutput: ["toolIO", "outputChars", ["tool.result", "tools.loaded_specs"]],
    subagent: ["toolIO", "", ["subagent.exchange"]],
    skillBody: ["skills", "", ["skill.body"]],
  };
  const toolNames: Record<string, number> = {};
  const byTurn = new Map<string, { n: number; reported: number; counted: number }>();
  const dupIds: Record<string, number> = {};
  const bucket = (t: number) => (t <= 1 ? "1" : t <= 3 ? "2-3" : t <= 10 ? "4-10" : t <= 30 ? "11-30" : "31+");
  const WATCHED = new Set(["disclose_context", "tool_load", "tool_call", "invoke_sub_agent", "fetch_cloud_config"]);
  let breakdowns = 0;
  let turns = 0;
  let withBreakdown = 0;
  const opts: Parameters<typeof runDoctor>[1] = {
    fs,
    onSession(dir: string, events: Event[]) {
      const st = createLedger({ manifest: BUILTIN, session: readSessionMeta(dir, fs) });
      let lastNote = 0;
      const seenIds = new Set<string>();
      const skillCalls = new Set<string>();

      let lastKiro: number | undefined;
      for (const ev of events) {
        if (ev.kind === "agent_note") lastNote = ev.chars;
        if (ev.pos.envId !== undefined && ev.kind !== "pending_interaction" && ev.kind !== "interaction_resolved") {
          if (seenIds.has(`${ev.kind}:${ev.pos.envId}`)) dupIds[ev.kind] = (dupIds[ev.kind] ?? 0) + 1;
          seenIds.add(`${ev.kind}:${ev.pos.envId}`);
        }
        if (ev.kind === "tool_call") {
          const key = WATCHED.has(ev.toolName) ? ev.toolName : ev.toolName.startsWith("mcp_") ? "(mcp_*)" : "(other)";
          toolNames[key] = (toolNames[key] ?? 0) + 1;
          if (ev.skill) {
            toolNames["(with skill disclosure)"] = (toolNames["(with skill disclosure)"] ?? 0) + 1;
            skillCalls.add(ev.callId);
          }
        }
        if (ev.kind === "user" && ev.opensTurn) turns += 1;
        if (ev.kind === "usage_summary" && ev.breakdown) {
          withBreakdown += 1;
          lastKiro = ev.breakdown.categories.kiroInstructions?.chars;
        }
        if (ev.kind === "session_start" && lastKiro !== undefined) {
          const f = ev.contentChars - ev.steeringFiles.reduce((s, x) => s + x.chars, 0) - ev.learningsChars - ev.knowledgeChars + lastNote;
          r4.push(Math.abs(f - lastKiro));
        }
        reduce(st, ev);
        if (ev.kind === "tool_result" && skillCalls.has(ev.callId)) {
          const b = view(st).blocks.find((x) => x.id === `m:${ev.pos.offset}`);
          const k = `(skill result ${b?.type ?? "none"} ${b?.status ?? "-"} ${typeof b?.meta.reason === "string" ? b.meta.reason : ""})`.replace(" )", ")");
          toolNames[k] = (toolNames[k] ?? 0) + 1;
        }
        if (ev.kind === "usage_summary" && ev.breakdown) {
          breakdowns += 1;
          const v = view(st);
          const cur = v.turns.at(-1)?.index;
          const sk = v.blocks.filter((b) => b.inWindow && b.type === "skill.body").length;
          toolNames["(breakdowns with a skill body in window)"] = (toolNames["(breakdowns with a skill body in window)"] ?? 0) + (sk > 0 ? 1 : 0);
          const h = v.window.residuals.find((x) => x.category === "history");
          if (h && cur !== undefined) {
            const e = byTurn.get(bucket(cur)) ?? { n: 0, reported: 0, counted: 0 };
            e.n += 1;
            e.reported += h.reported;
            e.counted += h.counted;
            byTurn.set(bucket(cur), e);
          }
          for (const [k, [cat, field, types]] of Object.entries(SUB_TYPES)) {
            const c = ev.breakdown.categories[cat];
            const rep = field ? (c?.sub?.[field] ?? 0) : 0;
            const mine = v.blocks.filter((b) => b.inWindow && types.includes(b.type));
            addSub(k, rep, mine.reduce((a, b) => a + b.chars, 0), mine.filter((b) => b.turnIndex === cur).reduce((a, b) => a + b.chars, 0));
          }
          for (const res of v.window.residuals) {
            const a = acc.get(res.category);
            if (!a) continue;
            a.breakdowns += 1;
            a.reported += res.reported;
            a.counted += res.counted;
            if (res.counted > res.reported) a.over += 1;
            a.absSum += Math.abs(res.reported - res.counted);
          }
        }
      }
    },
  };
  if (o.limit !== undefined) opts.limit = o.limit;
  if (o.now !== undefined) opts.now = o.now;
  const report = runDoctor(home, opts);
  const sortedR4 = [...r4].sort((a, b) => a - b);
  const categories: CategoryResidual[] = [...acc.entries()].map(([category, a]) => ({
    category,
    breakdowns: a.breakdowns,
    reportedChars: a.reported,
    countedChars: a.counted,
    overCounted: a.over,
    meanAbsResidual: a.breakdowns ? a.absSum / a.breakdowns : 0,
  }));
  const rec: Reconciliation = {
    breakdowns,
    turns,
    turnsWithoutBreakdown: Math.max(0, turns - withBreakdown),
    categories,
    r4: {
      checks: r4.length,
      within2: r4.filter((d) => d <= 2).length,
      maxAbsDiff: sortedR4.at(-1) ?? 0,
      medianAbsDiff: sortedR4.length ? sortedR4[Math.floor(sortedR4.length / 2)]! : 0,
    },
  };
  rec.subFields = [...sub.entries()].map(([field, e]) => ({ field, ...e }));
  rec.toolNames = toolNames;
  rec.historyByTurn = [...byTurn.entries()].map(([turns, e]) => ({ turns, ...e }));
  rec.duplicateIds = dupIds;
  report.reconciliation = rec;
  return report;
}
