// The app shell: top bar, then the window and the block list on the left, and the ranking,
// startup budget, turns and activity on the right. The drill-down opens over the page.
import { useEffect, type JSX } from "react";
import { follow, goHome, loadManifest, loadSessions, readRoute } from "./lib/api.js";
import { getState, setState, useStore } from "./lib/store.js";
import { TopBar } from "./components/TopBar.js";
import { SessionBrowser } from "./components/SessionBrowser.js";
import { WindowBar } from "./components/WindowBar.js";
import { BlockList } from "./components/BlockList.js";
import { TopConsumers } from "./components/TopConsumers.js";
import { DrillDown } from "./components/DrillDown.js";
import { ActivityFeed } from "./components/ActivityFeed.js";
import { StartupBudget } from "./components/StartupBudget.js";
import { Timeline } from "./components/Timeline.js";
import { Turns } from "./components/Turns.js";
import { SubAgentView } from "./components/SubAgentView.js";

function syncRoute(): void {
  const r = readRoute();
  const s = getState();
  if (r.session && r.session !== s.currentId) follow(r.session);
  if (!r.session && s.currentId) goHome();
  setState({ selectedId: r.block });
}

export function App(): JSX.Element {
  const current = useStore((s) => s.currentId);
  const hasData = useStore((s) => Boolean(s.data));
  const pickerOpen = useStore((s) => s.pickerOpen);
  // A new number style re-renders every panel that shows counts.
  const numberStyle = useStore((s) => s.numberStyle);
  useEffect(() => {
    void loadManifest();
    void loadSessions();
    syncRoute();
    window.addEventListener("hashchange", syncRoute);
    return () => window.removeEventListener("hashchange", syncRoute);
  }, []);
  return (
    <div className="app">
      <TopBar />
      <div />
      {!current && <SessionBrowser mode="page" />}
      {current && pickerOpen && <SessionBrowser mode="dialog" />}
      {current && !hasData && <p className="empty" data-testid="loading">Loading the session…</p>}
      {current && hasData && (
        <main className="main" key={numberStyle}>
          <div className="col col-main" tabIndex={0} role="region" aria-label="Window and blocks">
            <WindowBar />
            <Timeline />
            <BlockList />
          </div>
          <div className="col" tabIndex={0} role="region" aria-label="Rankings, turns and activity">
            <TopConsumers />
            <Turns />
            <StartupBudget />
            <ActivityFeed />
          </div>
        </main>
      )}
      <DrillDown key={`d-${numberStyle}`} />
      <SubAgentView key={`s-${numberStyle}`} />
    </div>
  );
}
