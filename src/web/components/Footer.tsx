// The page footer: the viewer version and the Kiro CLI version it was checked with (#49, D-114).
import type { JSX } from "react";
import { useStore } from "../lib/store.js";

export function Footer(): JSX.Element | null {
  const viewer = useStore((s) => s.viewerVersion);
  const checked = useStore((s) => s.checkedKiroCli);
  if (!viewer) return null;
  return (
    <footer className="page-foot muted">
      <span data-testid="viewer-version" title="After a Kiro CLI upgrade, run `kcv doctor` to check the session format.">
        kcv {viewer}
        {checked && <> · checked with Kiro CLI {checked}</>}
      </span>
    </footer>
  );
}
