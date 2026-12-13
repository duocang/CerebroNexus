// The Data info page (DIN-001 to DIN-008): what the data set is and what can be
// done with it. It reads the manifest and the level names of two columns, and
// nothing of the cells or of the expression.
import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { levelColors } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import { LoadingCard, Select } from "@cnx/ui";
import { UploadHost } from "../../shell/shell";
import type { PageProps } from "../../shell/shell";
import { loadLevels } from "../../projection/data";
import { statsReport } from "../report";
import { annotationColumns, cardsOf, categoricalOf, composeColumn, describe, exploreLinks, sampleColumn, thousands } from "./overview";
import type { Composition } from "./overview";

type Palette = Readonly<Record<string, readonly string[]>>;

const hasCells = (m: Manifest, name: string): boolean => categoricalOf(m, name)?.counts.some((n) => n > 0) ?? false;

async function compose(dataset: PageProps["dataset"], m: Manifest, name: string): Promise<Composition | null> {
  const column = categoricalOf(m, name);
  if (column === undefined) return null;
  const { levels } = await loadLevels(dataset, m, name);
  return composeColumn(column, levels, m.n_cells);
}

function Bars({ m, composition, palette }: { m: Manifest; composition: Composition; palette: Palette }): VNode {
  const column = categoricalOf(m, composition.column);
  const colors = levelColors(column?.counts.length ?? 0, column?.colors ?? null, palette[composition.column]);
  return (
    <div class="cnx-shares">
      {composition.shares.map((s) => (
        <div class="cnx-share-row" key={s.label}>
          <span class="cnx-share-label" title={s.label}>
            {s.label}
          </span>
          <span class="cnx-share-track" aria-hidden="true">
            <span class="cnx-share-fill" style={{ width: `${s.percent}%`, background: colors[s.level] ?? "" }} />
          </span>
          <span class="cnx-share-value">
            {thousands(s.count)} <small>{s.percent.toFixed(1)}%</small>
          </span>
        </div>
      ))}
      {composition.missing > 0 && <p class="cnx-hint">{thousands(composition.missing)} cells without an annotation are excluded.</p>}
    </div>
  );
}

interface Loaded {
  m: Manifest;
  sample: Composition | null;
}

/** What the old Viewer says at the top of Data info when its author said nothing. */
export const WELCOME_CLOSED = "Explore the loaded dataset using the pages in the sidebar.";
export const WELCOME_OPEN = "Please load your data set or explore the pre-loaded data.";

/** The welcome of the author (HTML, as the old Viewer took it), or the usual line; then the upload, where the app takes one. */
export function Top({ welcome, uploadSlot }: { welcome: string | undefined; uploadSlot: HTMLElement | null | undefined }): VNode {
  const upload = uploadSlot !== null && uploadSlot !== undefined;
  return (
    <>
      <h1 class="cnx-page-title">Data info</h1>
      <div class="cnx-welcome">{welcome !== undefined && welcome !== "" ? <div dangerouslySetInnerHTML={{ __html: welcome }} /> : <p>{upload ? WELCOME_OPEN : WELCOME_CLOSED}</p>}</div>
      {upload && (
        <section class="cnx-load" aria-label="Load data">
          <h2>Load data</h2>
          <UploadHost slot={uploadSlot} />
        </section>
      )}
    </>
  );
}

export function DataInfoPage({ shell, dataset, report, welcome, uploadSlot }: PageProps): VNode {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [annotation, setAnnotation] = useState<Composition | null>(null);
  const snapshot = useRef<Record<string, unknown>>({ kind: "data_info", ready: false });

  useEffect(() => {
    let live = true;
    setLoaded(null);
    setFailure(null);
    setChosen(null);
    setAnnotation(null);
    report(statsReport("data_info", () => snapshot.current));
    void dataset.manifest().then(async (m) => {
      try {
        const name = sampleColumn(m);
        const sample = name === null ? null : await compose(dataset, m, name);
        if (!live) return;
        setLoaded({ m, sample });
        setChosen(annotationColumns(m).find((c) => hasCells(m, c)) ?? null);
      } catch (e) {
        if (live) setFailure(e instanceof Error ? e.message : String(e));
      }
    });
    return () => {
      live = false;
      report(null);
    };
  }, [dataset]);

  useEffect(() => {
    if (loaded === null || chosen === null) return;
    let live = true;
    void compose(dataset, loaded.m, chosen).then(
      (c) => live && setAnnotation(c),
      (e: unknown) => live && setFailure(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [dataset, loaded, chosen]);

  const palette = shell.palette.value;
  const pages = shell.pages.value;
  if (failure !== null) {
    snapshot.current = { kind: "data_info", ready: false, error: failure };
    return (
      <>
        <Top welcome={welcome} uploadSlot={uploadSlot} />
        <p class="cnx-error" role="alert">
          {failure}
        </p>
      </>
    );
  }
  if (loaded === null) {
    snapshot.current = { kind: "data_info", ready: false };
    return (
      <>
        <Top welcome={welcome} uploadSlot={uploadSlot} />
        <LoadingCard />
      </>
    );
  }
  const { m, sample } = loaded;
  const head = describe(m);
  const cards = cardsOf(m, sample);
  const candidates = annotationColumns(m).filter((c) => hasCells(m, c));
  const links = exploreLinks(m, pages);
  const share = (c: Composition | null) => (c === null ? null : { column: c.column, total: c.total, missing: c.missing, items: c.shares.map((s) => ({ label: s.label, count: s.count, percent: s.percent })) });
  snapshot.current = {
    kind: "data_info",
    ready: chosen === null || (annotation !== null && annotation.column === chosen),
    name: head.name,
    description: head.description,
    organism: head.organism,
    date: head.date,
    source: head.source,
    cards,
    samples: share(sample),
    annotation: share(annotation),
    candidates,
    explore: links,
  };
  return (
    <>
      <Top welcome={welcome} uploadSlot={uploadSlot} />
      <section class="cnx-datainfo" aria-label="Dataset overview">
        <header class="cnx-datainfo-head">
          <h2>{head.name}</h2>
          {head.description !== null && <p class="cnx-description">{head.description}</p>}
          {(head.organism !== null || head.date !== null) && (
            <p class="cnx-hint cnx-datainfo-meta">
              {head.organism !== null && <span data-field="organism">{head.organism}</span>}
              {head.date !== null && <span data-field="date">Exported {head.date}</span>}
            </p>
          )}
        </header>
        <div class="cnx-cards" role="list">
          {cards.map((c) => (
            <div class="cnx-stat" role="listitem" key={c.label} data-card={c.label}>
              <strong>{thousands(c.value)}</strong>
              <span>{c.label}</span>
            </div>
          ))}
        </div>
        <div class="cnx-compositions">
          {sample !== null && (
            <section class="cnx-panel" aria-label="Sample composition">
              <h3>Sample composition</h3>
              <p class="cnx-hint">Cells per sample</p>
              <Bars m={m} composition={sample} palette={palette} />
            </section>
          )}
          {candidates.length > 0 && chosen !== null && (
            <section class="cnx-panel" aria-label="Cell annotations">
              <h3>Cell annotations</h3>
              <Select label="Group by" value={chosen} options={candidates.map((c) => ({ value: c, label: c }))} onChange={(c) => setChosen(c)} />
              {annotation !== null && annotation.column === chosen ? <Bars m={m} composition={annotation} palette={palette} /> : <LoadingCard />}
            </section>
          )}
        </div>
        {links.length > 0 && (
          <section class="cnx-explore" aria-label="Explore this dataset">
            <h3>Explore this dataset</h3>
            <div class="cnx-explore-grid">
              {links.map((l) => (
                <button type="button" class="cnx-explore-link" key={l.page} data-page-link={l.page} onClick={() => shell.goto(l.page)}>
                  <strong>{l.title}</strong>
                  <small>{l.detail}</small>
                  <span aria-hidden="true">→</span>
                </button>
              ))}
            </div>
          </section>
        )}
        {head.source !== null && (
          <section class="cnx-source" aria-label="Data source">
            <h3>Data source</h3>
            <p>{head.source}</p>
          </section>
        )}

      </section>
    </>
  );
}
