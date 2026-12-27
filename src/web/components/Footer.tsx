// The page footer: the versions (#49, D-114), how numbers are counted, and the project links.
import type { JSX } from "react";
import type { Provenance } from "../../core/types.js";
import { PROVENANCE } from "../lib/format.js";
import { useStore } from "../lib/store.js";

const REPO = "https://github.com/praveenc/kirocli-context-viewer";
const COUNTED: [Provenance, string][] = [
  ["reported", "Reported by kiro-cli"],
  ["derived", "Derived from reported numbers"],
  ["estimated", "Estimated, shown with ~"],
];

export function Footer(): JSX.Element {
  const viewer = useStore((s) => s.viewerVersion);
  const checked = useStore((s) => s.checkedKiroCli);
  return (
    <footer className="foot">
      <div className="wrap fgrid2">
        <div className="fb">
          <span className="logo" aria-hidden="true">kcv</span>
          <div>
            <b>Kiro context viewer</b>
            {viewer && <><br /><span data-testid="viewer-version" data-tip="After a Kiro CLI upgrade, run kcv doctor to check the session format.">Version {viewer}{checked && ` · checked with kiro-cli ${checked}`}</span></>}
            <br />Shows what fills an agent's context window, turn by turn.
          </div>
        </div>
        <div className="fl" data-testid="provenance-legend">
          <h2>How numbers are counted</h2>
          <ul>{COUNTED.map(([p, text]) => <li key={p} data-tip={PROVENANCE[p].help}>{PROVENANCE[p].mark} {text}</li>)}</ul>
        </div>
        <nav className="fl" aria-label="Project links">
          <h2>Project</h2>
          <ul>
            <li><a href={REPO} target="_blank" rel="noopener noreferrer">Source on GitHub</a></li>
            <li><a href={`${REPO}/issues`} target="_blank" rel="noopener noreferrer">Report an issue</a></li>
          </ul>
        </nav>
        <div className="fm">
          <span>Read from local session files. Nothing leaves this machine.</span>
          <span><kbd>←</kbd> <kbd>→</kbd> step through requests on the chart · <kbd>Esc</kbd> closes the inspector</span>
        </div>
      </div>
    </footer>
  );
}
