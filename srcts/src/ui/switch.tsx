// An on/off switch (the old Viewer's `materialSwitch` and its Preferences
// switches). `help` adds a small "i" after the label; hovering or focusing it,
// or a click, shows the text in a bubble.
import type { VNode } from "preact";
import { useId, useState } from "preact/hooks";

export interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  help?: string;
  disabled?: boolean;
}

export function Switch({ label, checked, onChange, help, disabled = false }: SwitchProps): VNode {
  const uid = useId();
  const [tip, setTip] = useState(false);
  const toggleTip = (e: KeyboardEvent): void => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setTip(!tip);
    }
  };
  return (
    <div class={`cnx-switch${tip ? " cnx-open" : ""}`} data-switch={label}>
      <span class="cnx-switch-text">
        <label for={`${uid}-input`}>{label}</label>
        {help !== undefined && (
          <span class="cnx-switch-info" role="button" tabIndex={0} aria-label={`About ${label}`} aria-controls={`${uid}-help`} aria-expanded={tip} onClick={() => setTip(!tip)} onKeyDown={toggleTip} onBlur={() => setTip(false)}>
            i
          </span>
        )}
      </span>
      <input id={`${uid}-input`} type="checkbox" role="switch" checked={checked} disabled={disabled} aria-describedby={help === undefined ? undefined : `${uid}-help`} onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)} />
      {help !== undefined && (
        <span id={`${uid}-help`} class="cnx-switch-tip" role="tooltip">
          {help}
        </span>
      )}
    </div>
  );
}
