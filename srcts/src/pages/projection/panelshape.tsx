// Two small parts of the Projection page's top that the old Viewer draws with its own rules: "Panel shape", the
// Wide / Square segments at the right of the page heading (they set what "Keep plots square" sets in the Settings
// drawer, which the old drawer leaves out because of them), and the locked field of a drop-down that has only one
// choice, already chosen (greyed, a lock, "only one" after the value).
import type { VNode } from "preact";

const SHAPES = [
  { shape: "wide", label: "Wide", title: "Use the available plot width" },
  { shape: "square", label: "Square", title: "Use equal plot width and height" },
] as const;

export function PanelShape({ square, onChange }: { square: boolean; onChange: (square: boolean) => void }): VNode {
  return (
    <span class="cnx-panel-shape" role="group" aria-label="Panel shape">
      <span class="cnx-panel-shape-label" aria-hidden="true">
        Panel shape
      </span>
      <span class="cnx-panel-shape-segments">
        {SHAPES.map((s) => (
          <button key={s.shape} type="button" title={s.title} aria-pressed={(s.shape === "square") === square} data-shape={s.shape} onClick={() => onChange(s.shape === "square")}>
            <i class={`cnx-panel-shape-icon cnx-${s.shape}`} aria-hidden="true" />
            {s.label}
          </button>
        ))}
      </span>
    </span>
  );
}

/** Font Awesome's lock (Free, CC BY 4.0), as the old locked field draws it. */
const LOCK = "M144 144v48H304V144c0-44.2-35.8-80-80-80s-80 35.8-80 80zM80 192V144C80 64.5 144.5 0 224 0s144 64.5 144 144v48h16c35.3 0 64 28.7 64 64V448c0 35.3-28.7 64-64 64H64c-35.3 0-64-28.7-64-64V256c0-35.3 28.7-64 64-64H80z";

export function LockedField({ label, value }: { label: string; value: string }): VNode {
  return (
    <div class="cnx-select cnx-locked">
      <span class="cnx-label">{label}</span>
      <button type="button" class="cnx-select-button" disabled aria-label={`${label}: ${value}, the only choice`}>
        {value}
        <small>only one</small>
        <svg class="cnx-icon" viewBox="0 0 448 512" aria-hidden="true" focusable="false">
          <path d={LOCK} />
        </svg>
      </button>
    </div>
  );
}
