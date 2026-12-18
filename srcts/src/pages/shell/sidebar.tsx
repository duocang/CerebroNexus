// The sidebar of the old Viewer (ui_page.R): the logo with the version, the
// data set switcher, the menu with its icons, and Preferences at the bottom.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { offerAllPanels } from "./panelpref";
import { applyTheme, Icon, Select, Switch, THEME_EVENT } from "@cnx/ui";
import type { ThemeMode } from "@cnx/ui";
import type { Shell } from "./state";

/** The glyph of each page: the old Viewer's, by the page it belongs to. */
export const PAGE_ICONS: Readonly<Record<string, string>> = {
  data_info: "info",
  projection: "home",
  linked_views: "link",
  groups: "layer-group",
  marker_genes: "list-alt",
  most_expressed_genes: "bullhorn",
  enriched_pathways: "sitemap",
  extra_material: "gift",
  immune_repertoire: "dna",
  trajectory: "route",
  spatial: "map-pin",
  trekker: "map-marked-alt",
  hla_tcr_motifs: "fingerprint",
  gene_expression: "signal",
  gene_id_conversion: "barcode",
  color_management: "palette",
  about: "at",
};

export function Brand({ title, version, logo }: { title: string; version?: string | undefined; logo?: string | undefined }): VNode {
  return (
    <header class="cnx-brand">
      {logo !== undefined && logo !== "" ? <div class="cnx-logo" role="img" aria-label={title} dangerouslySetInnerHTML={{ __html: logo }} /> : <strong>{title}</strong>}
      {version !== undefined && version !== "" && <span class="cnx-version">v{version}</span>}
    </header>
  );
}

export function Menu({ shell, onGo }: { shell: Shell; onGo: () => void }): VNode {
  const page = shell.page.value;
  return (
    <nav id="cnx-sidebar" aria-label="Pages">
      <ul>
        {shell.pages.value.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              data-page={p.id}
              aria-current={p.id === page ? "page" : undefined}
              onClick={() => {
                shell.goto(p.id);
                onGo();
              }}
            >
              <Icon name={PAGE_ICONS[p.id] ?? "info"} />
              <span>{p.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function DatasetSwitcher({ shell }: { shell: Shell }): VNode | null {
  const entries = shell.entries.value;
  if (entries.length < 2) return null;
  return <Select label="Dataset" value={shell.datasetKey.value ?? ""} options={entries.map((e) => ({ value: e.key, label: e.label }))} onChange={(k: string) => shell.selectDataset(k)} />;
}

const NEXT_THEME: Readonly<Record<ThemeMode, ThemeMode>> = { auto: "light", light: "dark", dark: "auto" };

/** The theme of the page: the system's, or light, or dark (spec 8.8; the old Viewer had one light theme). */
function ThemeToggle(): VNode {
  const [mode, setMode] = useState<ThemeMode>("auto");
  useEffect(() => {
    const media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
    return applyTheme(mode, document.documentElement, media, () => document.dispatchEvent(new Event(THEME_EVENT)));
  }, [mode]);
  return (
    <button type="button" class="cnx-theme-toggle" data-mode={mode} onClick={() => setMode(NEXT_THEME[mode])}>
      Theme: {mode}
    </button>
  );
}

/** What can be set for the whole Viewer; the switches are the old Viewer's, the ones this one still has. */
export function Preferences({ shell }: { shell: Shell }): VNode {
  const { gpu, showAllPanels, tooltips, highestOnTop } = shell.prefs;
  // the second switch is for a browser that has no GPU, or where the first one was turned off
  // Projection opens its actual context once the manifest is ready. Let it
  // report capability instead of synchronously probing a second canvas first.
  const noGpu = offerAllPanels(shell, shell.page.value !== "projection" || shell.error.value !== null);
  return (
    <section class="cnx-preferences" aria-label="Preferences">
      <div class="cnx-preferences-heading">Preferences</div>
      <Switch label="GPU acceleration" checked={gpu.value} onChange={(v) => (gpu.value = v)} help="Uses WebGL2 to draw plots. Turn off to use a 2D canvas. Large plots may then show only a sample of the points." />
      {noGpu && (
        <Switch
          label="Show all panels"
          checked={showAllPanels.value}
          onChange={(v) => (showAllPanels.value = v)}
          help="Without graphics hardware, plots start with fewer panels. Turn on to show all selected panels."
        />
      )}
      <Switch label="Cell tooltips" checked={tooltips.value} onChange={(v) => (tooltips.value = v)} help="Shows a cell's details on hover. A click still pins them." />
      <Switch label="Highest expression on top" checked={highestOnTop.value} onChange={(v) => (highestOnTop.value = v)} help="Gene expression draws the highest values on top. Off keeps the input order." />
      <ThemeToggle />
    </section>
  );
}
