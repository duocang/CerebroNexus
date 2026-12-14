// The Trekker insights (TRK-013 to TRK-015): a region under the picture, closed at first, with three tabs: the cell
// inspector, the data and QC numbers, and the Moran's I table. A tab that has nothing to show says so.
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import type { ReadonlySignal } from "@preact/signals";
import { Dialog, Icon } from "@cnx/ui";
import type { Info } from "./data";
import type { InsightTab, InspectorRecord } from "./inspector";
import { moranRows, positionRows, provenanceRows, rangeNote, salvageNote, statCards } from "./insights";

/** What the insights need of the page that holds them: the Trekker page and the Linked views page both are one. */
export interface InsightsHost {
  readonly inspector: {
    readonly open: ReadonlySignal<boolean>;
    readonly tab: ReadonlySignal<InsightTab>;
    readonly record: ReadonlySignal<InspectorRecord | null>;
    toggle(): void;
    openTab(tab: InsightTab): void;
  };
  readonly info: ReadonlySignal<Info>;
  examples(): Array<{ class: string; n: number | null; url: string }>;
  hasGenes(): boolean;
  setGene(gene: string | null): Promise<void>;
  /** The name of the tissue picture behind the nuclei, or `null` for none. */
  pictureName(): string | null;
}
type TrekkerSession = InsightsHost;

const TABS: ReadonlyArray<{ id: InsightTab; label: string }> = [
  { id: "cell", label: "Cell inspector" },
  { id: "qc", label: "Data and QC" },
  { id: "moran", label: "Spatial autocorrelation — Moran's I" },
];

function CellTab({ session }: { session: TrekkerSession }): VNode {
  const [big, setBig] = useState(false);
  const r = session.inspector.record.value;
  if (r === null) return <p class="cnx-hint cnx-insights-empty">Click a nucleus in any linked cell view to inspect its identity, physical neighbourhood and positioning evidence.</p>;
  return (
    <div class="cnx-inspector" data-inspector>
      <h4>{r.title}</h4>
      <p class="cnx-barcode">{r.barcode}</p>
      {r.clones.length > 0 && (
        <>
          <h5>Clonotype</h5>
          <dl data-clones>
            {r.clones.map((c) => (
              <>
                <dt key={`${c.receptor}-k`}>{c.receptor}</dt>
                <dd key={`${c.receptor}-v`}>
                  {c.clone}, {c.size} {c.size === 1 ? "cell" : "cells"} ({c.level})
                </dd>
              </>
            ))}
          </dl>
        </>
      )}
      <h5>Position</h5>
      <dl>
        <dt>Spatial</dt>
        <dd>{r.position[0]}</dd>
        <dt>UMAP</dt>
        <dd>{r.position[1]}</dd>
      </dl>
      <h5>Positioning</h5>
      <dl>
        {r.positioning.map(([k, v]) => (
          <>
            <dt key={`${k}-k`}>{k}</dt>
            <dd key={`${k}-v`}>{v}</dd>
          </>
        ))}
      </dl>
      {r.evidence !== null && (
        <>
          <h5>Positioning evidence</h5>
          <button type="button" class="cnx-evidence" aria-label="Enlarge positioning evidence" aria-haspopup="dialog" onClick={() => setBig(true)}>
            <img src={r.evidence} alt={`Positioning evidence for ${r.barcode}`} />
          </button>
          <p class="cnx-hint">Why this nucleus was placed here. Click to enlarge.</p>
          <Dialog open={big} title="Positioning evidence" onClose={() => setBig(false)}>
            <p class="cnx-evidence-cell">{r.barcode}</p>
            <img class="cnx-evidence-big" src={r.evidence} alt="Positioning evidence" />
          </Dialog>
        </>
      )}
      {r.neighbourhood !== null && (
        <>
          <h5>Niche of picked nucleus</h5>
          <p class="cnx-hint" data-neighbourhood-total>
            {r.neighbourhood.total.toLocaleString("en-US")} neighbours within {r.neighbourhood.radius} µm · by {r.neighbourhood.by ?? "cell type"}
          </p>
          {r.neighbourhood.total === 0 ? (
            <p class="cnx-hint">No other nuclei within this radius — increase the niche radius.</p>
          ) : (
            <ul class="cnx-niche" data-neighbourhood>
              {r.neighbourhood.rows.map((n) => (
                <li key={n.label} data-label={n.label}>
                  <span>{n.label}</span>
                  <span class="cnx-niche-bar" style={{ width: `${(n.share * 100).toFixed(1)}%` }} />
                  <span>{n.n.toLocaleString("en-US")}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <h5>Meta data</h5>
      <dl>
        {r.meta.map(([k, v]) => (
          <>
            <dt key={`${k}-k`}>{k}</dt>
            <dd key={`${k}-v`}>{v}</dd>
          </>
        ))}
      </dl>
    </div>
  );
}

function QcTab({ session }: { session: TrekkerSession }): VNode {
  const info = session.info.value;
  const cards = statCards(info.qc);
  const rows = positionRows(info.qc);
  const salvage = salvageNote(info.qc);
  const range = rangeNote(info.qc);
  const prov = provenanceRows(info, session.pictureName());
  const examples = session.examples();
  if (cards === null && rows === null && prov === null && examples.length === 0) return <p class="cnx-hint">The data set has no QC record.</p>;
  return (
    <div class="cnx-qc">
      {cards !== null && (
        <div class="cnx-cards">
          {cards.map((c) => (
            <div key={c.label} class="cnx-stat" data-card={c.label} data-state={c.state}>
              <span>{c.label}</span>
              <strong>{c.value}</strong>
              <span>{c.note}</span>
            </div>
          ))}
        </div>
      )}
      {(rows !== null || prov !== null) && (
        <div class="cnx-qc-cols">
          {(rows !== null || salvage !== null) && (
            <div>
              <h4 class="cnx-qc-sub">Positioning class distribution</h4>
              {rows !== null && (
                <table class="cnx-qc-table" data-table="positions">
                  <thead>
                    <tr>
                      <th>Spatial locations</th>
                      <th>Nuclei</th>
                      <th>Share</th>
                      <th>Handling</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.label}>
                        <td>{r.label}</td>
                        <td>{r.n.toLocaleString("en-US")}</td>
                        <td>{r.percent}</td>
                        <td>{r.handling}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {salvage !== null && <p class="cnx-note" data-note="salvage">{salvage}</p>}
            </div>
          )}
          {(prov !== null || range !== null) && (
            <div>
              <h4 class="cnx-qc-sub">Provenance</h4>
              {prov !== null && (
                <dl class="cnx-provenance" data-table="provenance">
                  {prov.map(([k, v]) => (
                    <>
                      <dt key={`${k}-k`}>{k}</dt>
                      <dd key={`${k}-v`} class={v === null ? "cnx-muted" : undefined}>
                        {v === null ? "not provided" : v}
                      </dd>
                    </>
                  ))}
                </dl>
              )}
              {range !== null && <p class="cnx-note" data-note="range">{range}</p>}
            </div>
          )}
        </div>
      )}
      {examples.length > 0 && (
        <div class="cnx-examples" data-table="examples">
          {examples.map((e) => (
            <figure key={e.class}>
              <img src={e.url} alt={`Example of ${e.class} locations`} />
              <figcaption>
                {e.class} location{e.class === "1" ? "" : "s"}
                {e.n === null ? "" : `, ${e.n.toLocaleString("en-US")} nuclei`}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

function MoranTab({ session }: { session: TrekkerSession }): VNode {
  const rows = moranRows(session.info.value);
  if (rows.length === 0) return <p class="cnx-hint">The data set has no Moran's I table.</p>;
  const linkable = session.hasGenes();
  return (
    <table class="cnx-qc-table" data-table="moran">
      <thead>
        <tr>
          <th>#</th>
          <th>Gene</th>
          <th>Moran's I</th>
          {linkable && <th />}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.gene}>
            <td>{r.rank}</td>
            <td>{r.gene}</td>
            <td>{r.value}</td>
            {linkable && (
              <td>
                <button type="button" class="cnx-link" data-gene={r.gene} onClick={() => void session.setGene(r.gene)}>
                  Show in plot →
                </button>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Insights({ session }: { session: TrekkerSession }): VNode {
  const open = session.inspector.open.value;
  const tab = session.inspector.tab.value;
  return (
    <section class="cnx-insights" data-open={open}>
      <button type="button" class="cnx-insights-head" aria-expanded={open} onClick={() => session.inspector.toggle()}>
        <span class="cnx-insights-text">
          <span class="cnx-insights-kicker">Trekker</span>
          <strong>Trekker insights</strong>
          <span class="cnx-insights-sub">Cell inspector, positioning quality and spatial autocorrelation</span>
        </span>
        <Icon name="chevron-right" class="cnx-chevron" />
      </button>
      {open && (
        <>
          <div class="cnx-tabs" role="tablist" aria-label="Trekker insights">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} data-tab={t.id} onClick={() => session.inspector.openTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          <div class="cnx-insights-body" role="tabpanel" data-panel={tab}>
            {tab === "cell" && <CellTab session={session} />}
            {tab === "qc" && <QcTab session={session} />}
            {tab === "moran" && <MoranTab session={session} />}
          </div>
        </>
      )}
    </section>
  );
}
