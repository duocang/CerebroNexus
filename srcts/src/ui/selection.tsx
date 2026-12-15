// The line of a page that says what is selected (the old Viewer's selection
// status): "Selection workspace" while nothing is, "Active cohort" with the
// number of cells and the buttons for it while something is. Both fill the
// same room, so the picture does not move when a selection is made.
import type { ComponentChildren, VNode } from "preact";
import { Icon } from "./icon";

export interface SelectionStatusProps {
  /** Selected cells; 0 or fewer is no selection. */
  count: number;
  noun?: string;
  /** Cells that are drawn, when it is worth saying ("Selected N / M cells"). */
  total?: number;
  /** Where the cells were selected, for a page of several panels. */
  where?: string;
  onFocus?: () => void;
  focusDisabled?: boolean;
  focused?: boolean | undefined;
  onClear: () => void;
  /** More buttons between the numbers and Focus (the table of the selection). */
  children?: ComponentChildren;
}

const thousands = (n: number): string => n.toLocaleString("en-US");

export function SelectionStatus({ count, noun = "cells", total, where, onFocus, focused, focusDisabled = false, onClear, children }: SelectionStatusProps): VNode {
  const active = count > 0;
  return (
    <div class={`cnx-selection-status${active ? " cnx-selection-bar" : ""}`} data-state={active ? "active" : "empty"} role="status">
      <Icon name={active ? "crop-simple" : "arrow-pointer"} class="cnx-selection-icon" />
      {active ? (
        <>
          <span class="cnx-selection-text">
            <span class="cnx-kicker">Active cohort</span>
            <span class="cnx-selection-count">
              {total === undefined ? `${thousands(count)} ${noun} selected` : `Selected ${thousands(count)} / ${thousands(total)} ${noun}`}
              {where !== undefined && ` in ${where}`}
            </span>
          </span>
          {children}
          {onFocus !== undefined && (
            <button type="button" class="cnx-selection-focus" disabled={focusDisabled} aria-pressed={focused} title={focused ? "Return to the previous view" : "Zoom this panel to the selection"} onClick={onFocus}>
              <Icon name="crop-simple" />
              Focus
            </button>
          )}
          <button type="button" class="cnx-selection-clear" title="Clear selection" onClick={onClear}>
            <Icon name="eraser" />
            Clear
          </button>
        </>
      ) : (
        <span class="cnx-selection-text">
          <span class="cnx-kicker">Selection workspace</span>
          <span class="cnx-selection-count">Drag on the plot to create an active cohort.</span>
        </span>
      )}
    </div>
  );
}
