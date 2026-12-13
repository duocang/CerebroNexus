// The Immune repertoire page (IMR-001 to IMR-003): the tabs the author chose and this build has. The Clonal UMAP
// is the first; the statistics tabs (Abundance, Diversity, ...) are added to `TABS` by the pages that make them.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { PageProps } from "../shell/shell";
import { ClonalUmap } from "./clonalumap";

export interface ImmuneTab {
  /** The name the data set's `immune_tabs` uses. */
  id: string;
  render: (props: PageProps) => VNode;
}

export const TABS: readonly ImmuneTab[] = [{ id: "Clonal UMAP", render: (p) => <ClonalUmap {...p} /> }];

export function ImmunePage(props: PageProps): VNode {
  const [chosen, setChosen] = useState<readonly string[] | null>(null);
  const [tab, setTab] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setChosen(null);
    setTab(null);
    void props.dataset.manifest().then((m) => {
      if (!live) return;
      const wanted = m.defaults?.immune_tabs;
      const names = TABS.map((t) => t.id).filter((id) => wanted === null || wanted === undefined || (wanted as readonly string[]).includes(id));
      setChosen(names);
      setTab(names[0] ?? null);
    });
    return () => {
      live = false;
    };
  }, [props.dataset]);
  const mine = TABS.find((t) => t.id === tab);
  return (
    <section class="cnx-immune">
      {chosen !== null && chosen.length > 1 && (
        <div class="cnx-tabs" role="tablist" aria-label="Immune repertoire">
          {chosen.map((id) => (
            <button key={id} type="button" role="tab" aria-selected={id === tab} data-tab={id} onClick={() => setTab(id)}>
              {id}
            </button>
          ))}
        </div>
      )}
      {chosen !== null && chosen.length === 0 && <p class="cnx-hint">None of the tabs of this page is available yet.</p>}
      {mine !== undefined && mine.render(props)}
    </section>
  );
}
