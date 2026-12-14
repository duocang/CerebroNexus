// The changes the content and attachment panels make to the recipe (spec 6.5):
// what a data set leaves out (`content.exclude`, `trajectories.exclude`), where
// its immune and HLA content comes from (`content.sources`), what it declares of
// its HLA table (`content.hla`), and the files attached to it (`attachments`,
// `analyses.markers`). Each one is an `Edit`; R checks it and sends the recipe
// back.
import type { Edit, RecipeDataset } from "./recipe";
import { datasetPath } from "./recipe";

export type ContentKind = NonNullable<NonNullable<RecipeDataset["content"]>["exclude"]>[number];
type Markers = NonNullable<NonNullable<RecipeDataset["analyses"]>["markers"]>;
export type MarkerSource = Extract<Markers, { mode: "import" }>["sources"][number];
type AttachedTable = NonNullable<NonNullable<RecipeDataset["attachments"]>["tables"]>[number];

export type ImmuneChoice = "unified_misc" | "attachment";

/** The file name of a path, as the lists of attached files show it. */
export const fileName = (path: string): string => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path;

export const isLeftOut = (d: RecipeDataset, kind: ContentKind): boolean => (d.content?.exclude ?? []).includes(kind);

/** Leave a kind of content out, or put it back in. An empty list is no list: the default (leave nothing out) applies again. */
export function editInclude(d: RecipeDataset, kind: ContentKind, include: boolean): Edit {
  const kept = (d.content?.exclude ?? []).filter((k) => k !== kind);
  const next = include ? kept : [...kept, kind];
  return { path: datasetPath(d.id, "content", "exclude"), value: next.length === 0 ? null : next };
}

/** The key a trajectory has in `trajectories.exclude`. */
export const trajectoryKey = (t: { method: string; name: string }): string => `${t.method}/${t.name}`;

export const isTrajectoryLeftOut = (d: RecipeDataset, t: { method: string; name: string }): boolean => (d.trajectories?.exclude ?? []).includes(trajectoryKey(t));

export function editTrajectory(d: RecipeDataset, t: { method: string; name: string }, include: boolean): Edit {
  const key = trajectoryKey(t);
  const kept = (d.trajectories?.exclude ?? []).filter((k) => k !== key);
  const next = include ? kept : [...kept, key];
  return { path: datasetPath(d.id, "trajectories", "exclude"), value: next.length === 0 ? null : next };
}

/** Where the immune repertoire comes from: the source's own, or the attached file (`attachment`). */
export const immuneChoice = (d: RecipeDataset): ImmuneChoice => (d.content?.sources?.immune_repertoire === "attachment" ? "attachment" : "unified_misc");

export function editImmuneSource(d: RecipeDataset, choice: ImmuneChoice): Edit {
  return { path: datasetPath(d.id, "content", "sources", "immune_repertoire"), value: choice === "unified_misc" ? null : choice };
}

export const hlaChoice = (d: RecipeDataset): ImmuneChoice => (d.content?.sources?.hla_tcr_motifs === "attachment" ? "attachment" : "unified_misc");

export function editHlaSource(d: RecipeDataset, choice: ImmuneChoice): Edit {
  return { path: datasetPath(d.id, "content", "sources", "hla_tcr_motifs"), value: choice === "unified_misc" ? null : choice };
}

/** One field of the HLA declaration (`content.hla.<key>`); an empty value takes the default again. */
export function editHla(d: RecipeDataset, key: "receptor_key" | "tcr_selection" | "tcr_selection_detail" | "observation_unit" | "lineage_column", value: string | null): Edit {
  return { path: datasetPath(d.id, "content", "hla", key), value: value === "" ? null : value };
}

export type AttachListKind = "tables" | "immune" | "hla";

const KIND_PATH: Record<AttachListKind, string> = { tables: "tables", immune: "immune", hla: "hla" };

/** Take one entry out of a list of attachments; the last one out takes the list with it. */
export function editRemoveAttachment(d: RecipeDataset, kind: AttachListKind, index: number): Edit {
  const list = (d.attachments?.[kind] ?? []) as unknown[];
  const next = list.filter((_, i) => i !== index);
  return { path: datasetPath(d.id, "attachments", KIND_PATH[kind]), value: next.length === 0 ? null : next };
}

/** The name an attached table has in the app: the one the recipe gives it, else the sheet or file it is. */
export function tableLabel(entry: AttachedTable): string {
  return entry.name ?? entry.sheet ?? fileName(entry.file.path);
}

export function editTableName(d: RecipeDataset, index: number, name: string): Edit {
  const list = d.attachments?.tables ?? [];
  const next = list.map((e, i) => (i === index ? { ...e, name: name === "" ? null : name } : e));
  return { path: datasetPath(d.id, "attachments", "tables"), value: next };
}

// -- imported markers -------------------------------------------------------------------

export interface MarkerImport {
  method: string;
  group: string;
  sources: MarkerSource[];
}

export function markerImport(d: RecipeDataset): MarkerImport | null {
  const m = d.analyses?.markers;
  return m !== undefined && m.mode === "import" ? { method: m.method, group: m.group, sources: m.sources } : null;
}

function withMarkers(d: RecipeDataset, next: MarkerImport | null): Edit {
  return {
    path: datasetPath(d.id, "analyses", "markers"),
    value: next === null ? { mode: "none" } : { mode: "import", method: next.method, group: next.group, sources: next.sources },
  };
}

export const editMarkerMethod = (d: RecipeDataset, method: string): Edit | null => {
  const m = markerImport(d);
  return m === null ? null : withMarkers(d, { ...m, method });
};

/** Change the column the imported markers are for; the levels of the sources have to be looked at again, which the issues say. */
export const editMarkerGroup = (d: RecipeDataset, group: string): Edit | null => {
  const m = markerImport(d);
  return m === null ? null : withMarkers(d, { ...m, group });
};

/** Change how a source's rows are for the groups: one level (`single`), or a column of levels (`multiple`). */
export function editMarkerSource(d: RecipeDataset, index: number, next: { mapping: "single"; level: string } | { mapping: "multiple"; column: string }): Edit | null {
  const m = markerImport(d);
  const at = m?.sources[index];
  if (m === null || at === undefined) return null;
  const source: MarkerSource = next.mapping === "single" ? { file: at.file, sheet: at.sheet, mapping: "single", level: next.level } : { file: at.file, sheet: at.sheet, mapping: "multiple", column: next.column };
  return withMarkers(d, { ...m, sources: m.sources.map((s, i) => (i === index ? source : s)) as MarkerImport["sources"] });
}

/** Take a source out; with none left there is no import. */
export function editRemoveMarkerSource(d: RecipeDataset, index: number): Edit | null {
  const m = markerImport(d);
  if (m === null) return null;
  const sources = m.sources.filter((_, i) => i !== index);
  return withMarkers(d, sources.length === 0 ? null : { ...m, sources: sources as MarkerImport["sources"] });
}

/** What a source says it is for, in words. */
export const sourceFor = (s: MarkerSource): string => (s.mapping === "single" ? `level ${s.level}` : `the levels in column ${s.column}`);
