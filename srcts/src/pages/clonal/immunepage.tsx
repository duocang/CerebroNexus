// The Immune repertoire page (IMR-001 to IMR-004): the title, and the tabs the author chose and the data set supports, as
// one row of tabs like the old Viewer's (visual-diff IR-01 to IR-05). The first is the Clonal projection, which the browser
// draws; the others (Abundance, Diversity, ...) are the statistics R serves, as one page (`rPage`) whose own tab is chosen
// from this row. More tabs are added to `TABS` by the pages that make them.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { PageHeader } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { HelpText } from "../scatter/helptext";
import { StatsControls } from "./statscontrols";
import { RPage } from "../stats/rpage";
import { ClonalUmap } from "./clonalumap";
import { Example } from "./example";
import { TAB_HELP } from "./immunehelp";
import { installOrdering } from "./ordering";

export const SUBTITLE = "Explore clonotype abundance, diversity, overlap, and clonal structure.";
export const NO_IMMUNE = "No immune repertoire data available.";

export interface ImmuneTab {
  /** The name the data set's `immune_tabs` uses. */
  id: string;
  /** The value of the radio of the R page that shows it, for a tab that R serves. */
  r?: string;
  /** The tab needs this many samples (Compare and SizeDist compare units). */
  minSamples?: number;
  render: (props: PageProps) => VNode;
}

const stats = (id: string, r: string, minSamples = 1): ImmuneTab => ({ id, r, minSamples, render: (p) => <ImmuneStats rid={r} {...p} /> });

export const TABS: readonly ImmuneTab[] = [
  { id: "Clonal UMAP", render: (p) => <ClonalUmap {...p} /> },
  stats("Abundance", "abundance"),
  stats("Diversity", "diversity"),
  stats("Homeostasis", "homeostasis"),
  stats("Isotype", "isotype"),
  stats("Paired Scatter", "scatter"),
  stats("Clone Sharing", "sharing"),
  stats("Compare", "compare", 2),
  stats("SizeDist", "sizes", 2),
];

/** The page R serves, with its own row of tabs set to `rid`. */
function ImmuneStats({ rid, ...props }: PageProps & { rid: string }): VNode {
  useEffect(() => {
    const block = document.getElementById("cnx-stat-immune_repertoire");
    const radio = block?.querySelector<HTMLInputElement>(`input[type="radio"][name$="-tab"][value="${rid}"]`) ?? null;
    if (radio === null || radio.checked) return;
    radio.checked = true;
    radio.dispatchEvent(new Event("change", { bubbles: true }));
  }, [rid]);
  return <><StatsControls tab={rid} /><RPage page="immune_repertoire" {...props} /></>;
}

const helpOf = (id: string) => TAB_HELP.find((h) => h.id === id);

/** The tabs a data set shows: what the author chose and the sample count allows. */
export function visibleTabs(wanted: readonly string[] | null | undefined, samples: number): string[] {
  return TABS.filter((t) => (wanted === null || wanted === undefined || wanted.includes(t.id)) && samples >= (t.minSamples ?? 1)).map((t) => t.id);
}

export function ImmunePage(props: PageProps): VNode {
  const [chosen, setChosen] = useState<readonly string[] | null>(null);
  const [tab, setTab] = useState<string | null>(null);
  // the groups of the statistics can be put in order by hand (IMR-006)
  useEffect(() => installOrdering(), []);
  useEffect(() => {
    let live = true;
    setChosen(null);
    void props.dataset.manifest().then((m) => {
      if (!live) return;
      const names = visibleTabs(m.defaults?.immune_tabs, m.immune?.samples.length ?? Infinity);
      setChosen(names);
      // the tab that was open stays open while the new data set shows it
      setTab((was) => (was !== null && names.includes(was) ? was : (names[0] ?? null)));
    });
    return () => {
      live = false;
    };
  }, [props.dataset]);
  const mine = TABS.find((t) => t.id === tab);
  const help = tab === null ? undefined : helpOf(tab);
  const info = {
    title: "Immune repertoire",
    body: (
      <>
        <p>{SUBTITLE}</p>
        {(chosen ?? []).map((id) => {
          const h = helpOf(id);
          return h === undefined ? null : (
            <section key={id}>
              <h4>{h.label}</h4>
              <HelpText text={h.detail} />
            </section>
          );
        })}
      </>
    ),
  };
  return (
    <section class="cnx-immune">
      <PageHeader title="Immune repertoire" subtitle={SUBTITLE} info={info} />
      {chosen !== null && chosen.length > 0 && (
        <div class="cnx-tabs" role="tablist" aria-label="Immune repertoire">
          {chosen.map((id) => (
            <button key={id} type="button" role="tab" aria-selected={id === tab} data-tab={id} title={helpOf(id)?.short} onClick={() => setTab(id)}>
              {helpOf(id)?.label ?? id}
            </button>
          ))}
        </div>
      )}
      {help !== undefined && (
        <div class="cnx-tab-help" data-tab-help={tab}>
          {help.summary} <Example key={help.id} help={help} />
        </div>
      )}
      {chosen !== null && chosen.length === 0 && <p class="cnx-hint">{NO_IMMUNE}</p>}
      {mine !== undefined && mine.render(props)}
    </section>
  );
}
