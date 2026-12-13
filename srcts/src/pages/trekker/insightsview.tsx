// The Trekker insights (TRK-013 to TRK-015): a region under the picture, closed at first, with three tabs: the cell
// inspector, the data and QC numbers, and the Moran's I table. A tab that has nothing to show says so.
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import type { InsightTab } from "./inspector";
import { moranRows, positionRows, provenanceRows, rangeNote, salvageNote, statCards } from "./insights";
import type { TrekkerSession } from "./session";

const TABS: ReadonlyArray<{ id: InsightTab; label: string }> = [
  { id: "cell", label: "Cell inspector" },
  { id: "qc", label: "Data and QC" },
  { id: "moran", label: "Spatial autocorrelation — Moran's I" },
];

function CellTab({ session }: { session: TrekkerSession }): VNode {
  const [big, setBig] = useState(false);
  const r = session.inspector.record.value;
  if (r === null) return <p class="cnx-hint">Click a nucleus in any linked cell view to inspect its identity, physical neighbourhood and positioning evidence.</p>;
  const at = (v: number): string => String(Number(v.toPrecision(6)));
  return (
    <div class="cnx-inspector" data-inspector>
      <h4>{r.title}</h4>
      <dl>
        <dt>Barcode</dt>
        <dd>{r.barcode}</dd>
        <dt>Position</dt>
        <dd>
          {at(r.tissue[0])}, {at(r.tissue[1])}
        </dd>
        <dt>UMAP</dt>
        <dd>
          {at(r.umap[0])}, {at(r.umap[1])}
        </dd>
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
        <button type="button" class="cnx-evidence" aria-label="Positioning evidence, click to enlarge" aria-pressed={big} onClick={() => setBig(!big)}>
          <img src={r.evidence} alt="Positioning evidence" data-big={big} />
        </button>
      )}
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
      {r.neighbourhood !== null && (
        <>
          <h5>Neighbourhood</h5>
          <p class="cnx-hint" data-neighbourhood-total>
            {r.neighbourhood.total.toLocaleString("en-US")} nuclei within {r.neighbourhood.radius} µm, this one included
          </p>
          <ul class="cnx-niche" data-neighbourhood>
            {r.neighbourhood.rows.map((n) => (
              <li key={n.label} data-label={n.label}>
                <span>{n.label}</span>
                <span class="cnx-niche-bar" style={{ width: `${(n.share * 100).toFixed(1)}%` }} />
                <span>{n.n.toLocaleString("en-US")}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <h5>Metadata</h5>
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
  const prov = provenanceRows(info);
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
      {rows !== null && (
        <table class="cnx-qc-table" data-table="positions">
          <thead>
            <tr>
              <th>Locations</th>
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
      {salvage !== null && <p class="cnx-note">{salvage}</p>}
      {range !== null && <p class="cnx-note">{range}</p>}
      {prov !== null && (
        <dl class="cnx-provenance" data-table="provenance">
          {prov.map(([k, v]) => (
            <>
              <dt key={`${k}-k`}>{k}</dt>
              <dd key={`${k}-v`}>{v}</dd>
            </>
          ))}
        </dl>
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
        Trekker insights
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
