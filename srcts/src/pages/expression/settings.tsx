// The Settings drawer of the Gene expression page, as the old page has it:
// Appearance, Data and Group filters, each with its own info button.
import type { ComponentChildren, VNode } from "preact";
import { useId } from "preact/hooks";
import { Drawer, InfoButton, Slider, Switch } from "@cnx/ui";
import { Filters } from "../projection/filters";
import { AppearanceInfo, APPEARANCE_TITLE, FILTERS_INFO, FILTERS_TITLE } from "./info";
import type { ExpressionSession } from "./session";

function SettingsSection({ title, info, infoTitle, children }: { title: string; info?: ComponentChildren; infoTitle?: string; children: ComponentChildren }): VNode {
  const uid = useId();
  return (
    <section class="cnx-section" aria-labelledby={`${uid}-title`}>
      <header>
        <h4 id={`${uid}-title`}>{title}</h4>
        {info !== undefined && <InfoButton title={infoTitle ?? title}>{info}</InfoButton>}
      </header>
      {children}
    </section>
  );
}

export function ExpressionSettings({ session: s, open, onClose }: { session: ExpressionSession; open: boolean; onClose: () => void }): VNode {
  const pct = s.state.value.appearance.pct;
  return (
    <Drawer open={open} title="Settings" movable onClose={onClose}>
      <SettingsSection title="Appearance" info={<AppearanceInfo />} infoTitle={APPEARANCE_TITLE}>
        <Slider label="Point size" min={1} max={20} step={0.5} value={s.pointSize.value} onChange={(v) => void s.setAppearance({ pointSize: v })} />
        <Slider label="Point opacity" min={0.1} max={1} step={0.05} value={s.opacity.value} onChange={(v) => void s.setAppearance({ opacity: v })} />
        <Switch label="Draw border around cells" checked={s.border.value} onChange={(v) => s.setBorder(v)} />
        <Switch label="Keep plots square" checked={s.square.value} onChange={(v) => void s.setAppearance({ square: v })} />
      </SettingsSection>
      <SettingsSection title="Data">
        <Switch label="Highest expression on top" checked={s.topFirst.value} onChange={(v) => void s.setTopFirst(v)} />
        <Slider label="Show % of cells" min={10} max={100} step={5} value={pct} onChange={(v) => void s.setAppearance({ pct: v })} />
      </SettingsSection>
      <Filters session={s} title="Group filters" info={FILTERS_INFO} infoTitle={FILTERS_TITLE} />
    </Drawer>
  );
}
