// The status bar (spec 6.11): how many problems block the build, what runs in
// the background, and the build button. The counts and whether the button
// works are what R said in `bld_state.build`; nothing is counted here.
import type { VNode } from "preact";
import type { BldBuild } from "@cnx/bridge";

export interface StatusBarProps {
  build: BldBuild;
  background: string | null;
  notice: string | null;
  /** The last message from R that the page could not read (a fault of the protocol), or `null`. */
  fault: string | null;
  connected: boolean;
  /** Whether there is anything to cancel (R's tasks, as `bld_jobs` lists them). */
  working: boolean;
  onGoToProblem(): void;
  onGoToNote(): void;
  onCancel(): void;
  onBuild(): void;
}

/** What R sent that the page cannot read: said in the page, not only to the console, because what it shows may be out of date. */
export function FaultNote({ fault }: { fault: string }): VNode {
  return (
    <p class="bld-error bld-fault" role="alert" data-field="fault">
      {`R sent something this page cannot read: ${fault}`}
    </p>
  );
}

export function StatusBar({ build, background, notice, fault, connected, working, onGoToProblem, onGoToNote, onCancel, onBuild }: StatusBarProps): VNode {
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
        {build.warnings > 0 && " "}
        {build.warnings > 0 && (
          <button type="button" class="bld-notes" onClick={onGoToNote}>
            {build.warnings === 1 ? "1 note" : `${build.warnings} notes`}
          </button>
        )}
      </p>
      <p class="bld-background" data-field="background">
        {background ?? ""}
      </p>
      {working && (
        <button type="button" data-action="cancel-all" disabled={!connected} onClick={onCancel}>
          Cancel all
        </button>
      )}
      {fault !== null && <FaultNote fault={fault} />}
      <p class="bld-notice" role="status" aria-live="polite">
        {!connected ? "Not connected to R. Waiting to reconnect." : (notice ?? "")}
      </p>
      <button type="button" class="bld-build" disabled={!build.enabled || !connected} onClick={onBuild}>
        {build.running ? "Building" : "Build"}
      </button>
    </footer>
  );
}
