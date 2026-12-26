// The activity feed (FR-10): what the agent did, newest first. Every item has an icon and a text
// label, so the kind never rests on color alone.
import { useState, type JSX } from "react";
import type { ActivityItem, ActivityKind, Block } from "../../core/types.js";
import { openItem, openSub } from "../lib/api.js";
import { STATUS_LABEL } from "../lib/format.js";
import { useStore } from "../lib/store.js";
import { Panel } from "./common.js";
import { Icon } from "./Icon.js";
import "./feed.css";

const LIMIT = 200;

const KINDS: Record<ActivityKind, { icon: string; label: string }> = {
  tool: { icon: "wrench", label: "Tool call" },
  skill: { icon: "book-open", label: "Skill loaded" },
  steering: { icon: "file", label: "Steering included" },
  hook: { icon: "zap", label: "Hook" },
  subagent_start: { icon: "users", label: "Sub-agent started" },
  subagent_end: { icon: "users", label: "Sub-agent ended" },
  compaction: { icon: "archive", label: "Compaction" },
  revert: { icon: "refresh", label: "Revert" },
};

function activityName(a: ActivityItem): string {
  switch (a.kind) {
    case "tool":
      return a.tool ?? "tool";
    case "skill":
    case "steering":
    case "hook":
      return a.name ?? "";
    case "subagent_start":
    case "subagent_end":
      return a.agent ?? "sub-agent";
    case "compaction":
      return "Context compacted";
    case "revert":
      return "Checkpoint reverted";
  }
}

function Item({ a, sessionId, block }: { a: ActivityItem; sessionId: string; block: Block | undefined }): JSX.Element {
  const k = KINDS[a.kind];
  const name = activityName(a);
  const content = (
    <>
      <Icon name={k.icon} size={14} />
      <span className="fd-kind">{k.label}</span>
      <span className="fd-name" data-testid="activity-name">
        {name}
      </span>
    </>
  );
  return (
    <li data-testid="activity-item" data-kind={a.kind} data-status={a.status} data-line={a.line}>
      <span className="when" title={`Turn ${a.turnIndex}`}>
        {a.turnIndex > 0 ? `T${a.turnIndex}` : ""}
      </span>
      {block ? (
        <button type="button" className="fd-main" onClick={() => openItem(sessionId, block)} title="Open in the inspector">
          {content}
        </button>
      ) : (
        <span className="fd-main">{content}</span>
      )}
      {a.status && <span className={`badge ${a.status}`}>{STATUS_LABEL[a.status] ?? a.status}</span>}
      {a.subExecutionId && (
        <button type="button" className="btn small" data-sub={a.subExecutionId} onClick={() => openSub(a.subExecutionId!)}>
          Open run
        </button>
      )}
    </li>
  );
}

export function ActivityFeed(): JSX.Element | null {
  const data = useStore((s) => s.data);
  const [all, setAll] = useState(false);
  if (!data) return null;
  const items = data.activity.slice().reverse();
  const shown = all ? items : items.slice(0, LIMIT);
  const more = items.length > LIMIT;
  return (
    <Panel
      title="Activity"
      id="activity"
      actions={
        <>
          <span className="muted">newest first</span>
          {more && (
            <button type="button" className="btn small" aria-pressed={all} onClick={() => setAll((v) => !v)}>
              {all ? `Show last ${LIMIT}` : `Show all (${items.length})`}
            </button>
          )}
        </>
      }
    >
      {items.length === 0 ? (
        <p className="muted">No activity yet.</p>
      ) : (
          <ul className="feed fd-feed" data-testid="activity-feed">
            {shown.map((a) => (
              <Item key={a.id} a={a} sessionId={data.id} block={a.blockId ? data.byId.get(a.blockId) : undefined} />
            ))}
          </ul>
      )}
    </Panel>
  );
}
