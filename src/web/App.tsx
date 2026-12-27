// The app shell. With no session open, the session list. With one open, one column: the figures, what
// to fix, the chart, the turns, where the window goes and the blocks, with the inspector over it.
import { useEffect, type JSX } from "react";
import { follow, goHome, loadManifest } from "./lib/api.js";
import { MomentProvider } from "./lib/moment.js";
import { readRoute, sameSel } from "./lib/nav.js";
import { getState, setState, useStore, type SessionData } from "./lib/store.js";
import { BlocksTable } from "./components/BlocksTable.js";
import { Breakdown } from "./components/Breakdown.js";
import { ContextChart } from "./components/ContextChart.js";
import { Figures } from "./components/Figures.js";
import { Findings } from "./components/Findings.js";
import { Footer } from "./components/Footer.js";
import { Inspector } from "./components/Inspector.js";
import { SessionBrowser } from "./components/SessionBrowser.js";
import { Tooltip } from "./components/Tooltip.js";
import { TopBar } from "./components/TopBar.js";
import { Turns } from "./components/Turns.js";

function syncRoute(): void {
  const r = readRoute();
  if (r.session && r.session !== getState().currentId) follow(r.session);
  if (!r.session && getState().currentId) goHome();
  const { sel, hist } = getState();
  // The browser's own Back also goes one view back in the inspector.
  if (!sameSel(r.sel, sel)) setState({ sel: r.sel, hist: r.sel && sameSel(hist.at(-1), r.sel) ? hist.slice(0, -1) : [] });
}

function Dashboard({ data }: { data: SessionData }): JSX.Element {
  return (
    <MomentProvider data={data}>
      <main className="wrap page" data-testid="dashboard">
        <Figures />
        <Findings />
        <ContextChart />
        <Turns />
        <Breakdown />
        <BlocksTable />
      </main>
      <Inspector />
    </MomentProvider>
  );
}

export function App(): JSX.Element {
  const current = useStore((s) => s.currentId);
  const data = useStore((s) => s.data);
  const pickerOpen = useStore((s) => s.pickerOpen);
  const missing = useStore((s) => s.stream === "missing");
  useEffect(() => {
    void loadManifest();
    syncRoute();
    window.addEventListener("hashchange", syncRoute);
    return () => window.removeEventListener("hashchange", syncRoute);
  }, []);
  return (
    <>
      <div className={current ? "shell" : "shell home"} inert={Boolean(current && pickerOpen)}>
        <TopBar />
        {!current && <main className="home-main"><SessionBrowser mode="page" /></main>}
        {current && !data && !missing && <p className="empty" role="status" data-testid="loading">Loading the session…</p>}
        {current && !data && missing && (
          <p className="empty" role="alert" data-testid="missing">
            This session does not exist. <button type="button" className="lnk" onClick={goHome}>Show all sessions</button>
          </p>
        )}
        {current && data && <Dashboard key={current} data={data} />}
        <Footer />
      </div>
      {current && pickerOpen && <SessionBrowser mode="dialog" />}
      <Tooltip />
    </>
  );
}
