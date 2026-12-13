// The status bar (spec 6.11): how many problems block the build, what runs in
// the background, and the build button. The counts and whether the button
// works are what R said in `bld_state.build`; nothing is counted here.
import type { VNode } from "preact";
import type { BldBuild } from "@cnx/bridge";

export interface StatusBarProps {
  build: BldBuild;
  background: string | null;
  notice: string | null;
  connected: boolean;
  onGoToProblem(): void;
  onBuild(): void;
}

export function StatusBar({ build, background, notice, connected, onGoToProblem, onBuild }: StatusBarProps): VNode {
  return (
    <footer class="bld-statusbar">
      <p class="bld-counts">
        {build.blocking > 0 ? (
          <button type="button" class="bld-problems" onClick={onGoToProblem}>
            {build.blocking === 1 ? "1 item needs attention" : `${build.blocking} items need attention`}
          </button>
        ) : (
          <span>Nothing needs attention</span>
        )}
        {build.warnings > 0 && <span class="bld-warnings"> {build.warnings === 1 ? "1 note" : `${build.warnings} notes`}</span>}
      </p>
      <p class="bld-background">{background ?? ""}</p>
      <p class="bld-notice" role="status" aria-live="polite">
        {!connected ? "Not connected to R. Waiting to reconnect." : (notice ?? "")}
      </p>
      <button type="button" class="bld-build" disabled={!build.enabled || !connected} onClick={onBuild}>
        Build
      </button>
    </footer>
  );
}
