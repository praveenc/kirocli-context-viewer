// The details drawer: everything that is not needed at a glance. The startup budget, the activity
// feed, the full blocks table with its filters, turns and credits, and how the numbers are made.
import { useEffect, useRef, type JSX, type KeyboardEvent } from "react";
import { PROVENANCE_HELP, PROVENANCE_LABEL } from "../lib/format.js";
import { getState, setState, useStore, type DrawerTab } from "../lib/store.js";
import { ActivityFeed } from "./ActivityFeed.js";
import { BlockList } from "./BlockList.js";
import { ProvenanceLegend } from "./common.js";
import { Icon } from "./Icon.js";
import { StartupBudget } from "./StartupBudget.js";
import { Timeline } from "./Timeline.js";
import { CreditSplit, Turns } from "./Turns.js";
import { WindowBar } from "./WindowBar.js";

const TABS: { id: DrawerTab; label: string }[] = [
  { id: "startup", label: "Startup budget" },
  { id: "activity", label: "Activity" },
  { id: "blocks", label: "All blocks" },
  { id: "turns", label: "Turns and credits" },
  { id: "about", label: "About the numbers" },
];

function About(): JSX.Element {
  return (
    <div className="about">
      <ProvenanceLegend />
      <dl>
        {(["reported", "derived", "estimated"] as const).map((p) => (
          <div key={p}>
            <dt className={`num-${p}`}>{PROVENANCE_LABEL[p]}</dt>
            <dd>{PROVENANCE_HELP[p]}</dd>
          </div>
        ))}
      </dl>
      <p>Kiro CLI writes no token count for a block. The viewer shares Kiro CLI’s own total out by characters, so the size of one item is close but not exact, and the sizes always add up to that total.</p>
      <p>To see how a number was made, hold the pointer over it.</p>
    </div>
  );
}

function Body({ tab }: { tab: DrawerTab }): JSX.Element {
  const closeRef = useRef<HTMLButtonElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const close = (): void => setState({ drawer: undefined });
  useEffect(() => {
    const from = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent): void => {
      // A sub-agent run opens above the drawer; Escape closes that first.
      if (e.key === "Escape" && !getState().subId) close();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
    };
  }, []);
  function onTabKey(e: KeyboardEvent): void {
    const i = TABS.findIndex((t) => t.id === tab);
    const to = e.key === "ArrowRight" ? (i + 1) % TABS.length : e.key === "ArrowLeft" ? (i + TABS.length - 1) % TABS.length : -1;
    if (to < 0) return;
    e.preventDefault();
    setState({ drawer: TABS[to]!.id });
    tabsRef.current?.querySelectorAll<HTMLElement>("[role=tab]")[to]?.focus();
  }
  return (
    <>
      <div className="drawer-scrim" onClick={close} />
      <aside className="drawer details-drawer" role="dialog" aria-modal="true" aria-labelledby="details-title" data-testid="details">
        <header className="drawer-head">
          <h2 id="details-title">Details</h2>
          <button type="button" className="btn icon-btn" ref={closeRef} onClick={close} aria-label="Close details" data-testid="details-close">
            <Icon name="x" size={16} />
          </button>
        </header>
        <div className="drawer-tabs" role="tablist" aria-label="Details" ref={tabsRef} onKeyDown={onTabKey}>
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={t.id === tab} aria-controls="details-panel" tabIndex={t.id === tab ? 0 : -1} onClick={() => setState({ drawer: t.id })}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="drawer-body" role="tabpanel" id="details-panel" aria-labelledby={`tab-${tab}`} tabIndex={0}>
          {tab === "startup" && <StartupBudget />}
          {tab === "activity" && <ActivityFeed />}
          {tab === "blocks" && <><WindowBar /><BlockList /></>}
          {tab === "turns" && <><CreditSplit /><Turns /><Timeline /></>}
          {tab === "about" && <About />}
        </div>
      </aside>
    </>
  );
}

export function DetailsDrawer(): JSX.Element | null {
  const tab = useStore((s) => (s.data ? s.drawer : undefined));
  return tab ? <Body tab={tab} /> : null;
}
