import { render } from "preact";
import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Drawer, MultiSelect, SettingsButton } from "@cnx/ui";

const prefix = "immune_repertoire-";

// Keep the bound controls alive when the drawer closes. The R page still owns their values.
export function StatsControls({ tab }: { tab: string }): VNode {
  const [open, setOpen] = useState(false);
  const slot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const order = document.getElementById(prefix + "order")?.closest<HTMLElement>(".shiny-input-container");
    const list = document.querySelector<HTMLElement>("#cnx-stat-immune_repertoire details.cnx-order");
    const repeats = document.getElementById(prefix + "n_boots")?.closest<HTMLElement>(".shiny-input-container");
    const restore: Array<() => void> = [];
    for (const field of [order, list, repeats]) {
      if (!field) continue;
      const anchor = document.createComment("immune setting");
      const hidden = field.hidden;
      field.before(anchor);
      if (open && slot.current && (field !== repeats || tab === "diversity")) {
        slot.current.append(field);
        field.hidden = false;
      } else field.hidden = true;
      restore.push(() => {
        anchor.replaceWith(field);
        field.hidden = hidden;
      });
    }
    return () => restore.forEach((f) => f());
  }, [tab, open]);
  useEffect(() => {
    if (tab !== "compare") return;
    const select = document.getElementById(prefix + "compare_units") as HTMLSelectElement | null;
    const field = select?.closest<HTMLElement>(".shiny-input-container");
    if (!select || !field) return;
    const host = document.createElement("div");
    const native = document.createElement("div");
    native.hidden = true;
    native.append(...Array.from(field.childNodes));
    field.append(native, host);
    const sync = (): void => {
      render(
        <MultiSelect chips label="Groups to compare (select ≥ 2):"
          options={Array.from(select.options, (o) => ({ value: o.value, label: o.text }))}
          values={Array.from(select.selectedOptions, (o) => o.value)}
          onChange={(values) => {
            for (const option of Array.from(select.options)) option.selected = values.includes(option.value);
            select.dispatchEvent(new Event("change", { bubbles: true }));
          }} />,
        host,
      );
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(select, { childList: true, subtree: true, attributes: true });
    select.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      select.removeEventListener("change", sync);
      render(null, host);
      host.remove();
      native.replaceWith(...Array.from(native.childNodes));
    };
  }, [tab]);
  return (
    <div class="cnx-toolbar-actions">
      <SettingsButton open={open} onClick={() => setOpen(true)} />
      <Drawer open={open} movable title="Settings" onClose={() => setOpen(false)}>
        <div ref={slot} />
      </Drawer>
    </div>
  );
}
