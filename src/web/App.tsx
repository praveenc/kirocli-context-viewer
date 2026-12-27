// The app shell. With no session open, the session list. With one open: the finding, four figures,
// the context chart and the ranked list, with the inspector beside them and the details drawer on top.
import { useEffect, type JSX } from "react";
import { follow, goHome, loadManifest, readRoute } from "./lib/api.js";
import { getState, setState, useStore } from "./lib/store.js";
import { TopBar } from "./components/TopBar.js";
import { SessionBrowser } from "./components/SessionBrowser.js";
import { Footer } from "./components/Footer.js";
import { Finding } from "./components/Finding.js";
import { ContextChart } from "./components/ContextChart.js";
import { Consumers } from "./components/Consumers.js";
import { Inspector } from "./components/Inspector.js";
import { DetailsDrawer } from "./components/DetailsDrawer.js";
import { SubAgentView } from "./components/SubAgentView.js";

function syncRoute(): void {
  const r = readRoute();
  const s = getState();
  if (r.session && r.session !== s.currentId) follow(r.session);
  if (!r.session && s.currentId) goHome();
  setState({ selectedId: r.block, selectedRow: r.row });
}

export function App(): JSX.Element {
  const current = useStore((s) => s.currentId);
  const hasData = useStore((s) => Boolean(s.data));
  const pickerOpen = useStore((s) => s.pickerOpen);
  const missing = useStore((s) => s.stream === "missing");
  const drawerOpen = useStore((s) => Boolean(s.data && s.drawer));
  useEffect(() => {
    void loadManifest();
    syncRoute();
    window.addEventListener("hashchange", syncRoute);
    return () => window.removeEventListener("hashchange", syncRoute);
  }, []);
  return (
    <div className={current ? "app" : "app home-page"}>
      <div className="shell" inert={drawerOpen || Boolean(current && pickerOpen)}>
        <TopBar />
        {!current && <SessionBrowser mode="page" />}
        {current && !hasData && !missing && <p className="empty" data-testid="loading">Loading the session…</p>}
        {current && !hasData && missing && (
          <p className="empty" role="alert" data-testid="missing">
            This session does not exist.{" "}
            <button type="button" className="linklike" onClick={goHome}>
              Show all sessions
            </button>
          </p>
        )}
        {current && hasData && (
          <main className="dashboard" data-testid="dashboard">
            <Finding />
            <div className="work">
              <div className="work-main">
                <ContextChart />
                <Consumers />
              </div>
              <Inspector />
            </div>
          </main>
        )}
        <Footer />
      </div>
      {current && pickerOpen && <SessionBrowser mode="dialog" />}
      <DetailsDrawer />
      <SubAgentView />
    </div>
  );
}
