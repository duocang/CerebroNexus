// The Network data table (HLA-020 to HLA-022): the rows behind the picture on the Motif Network tab, at two grains. A
// row of the node grain is one CDR3 node, a row of the cell grain is one observation of a node (a cell for a
// single-cell data set, an analysis unit for a bulk one). Both are read from what the data set holds for the network:
// the node table, the cells of each node and the component of each node. Nothing here asks R.
import type { Manifest } from "@cnx/protocol";
import type { Network } from "./data";
import { PAIR_BOTH } from "./scope";

export type Hla = NonNullable<Manifest["hla"]>;
export type Grain = "node" | "cell";

export const SAMPLES = "samples";
export const SIDE = "allele side";

/** The alleles of a pair scope and which of them each node (`sides`: 1, 2 or both as 3) or cell (`side`: 1 or 2) is on (HLA-020). */
export interface PairSides {
  one: string;
  two: string;
  sides?: Uint8Array;
  side?: Uint8Array;
}

const sideName = (p: PairSides, s: number): string => (s === 1 ? p.one : s === 2 ? p.two : s === 3 ? PAIR_BOTH : "");

export interface NetTable {
  grain: Grain;
  columns: readonly string[];
  /** Columns whose cells are numbers (right-aligned, sorted as numbers). */
  numeric: readonly boolean[];
  /** The column that lists the samples, or -1: shown as its first sample and an ellipsis (HLA-020). */
  samples: number;
  rows: number;
  /** The full text of a cell of a row; it is what search, sort and the download use. */
  text(column: number, row: number): string;
}

/** How a data set names what a row of the network counts (HLA-037). */
export function unitWords(h: Pick<Hla, "observation_unit">): { singular: string; plural: string } {
  return h.observation_unit === "analysis_unit" ? { singular: "analysis unit", plural: "analysis units" } : { singular: "cell", plural: "cells" };
}

/** How many values a node has in a column, from the text of its `_dist` companion ("2 types: A (5), B (2)"). */
export function typesOf(dist: string): number {
  const m = /^(\d+) type/.exec(dist);
  return m === null ? 1 : Number(m[1]);
}

/**
 * A node holds cells, so what it says of a column is a distribution: where it has one value that is the text, where it
 * has more the cell is the distribution itself ("2 types: A (5), B (2)"). The mode alone would make a mixed node look
 * settled.
 */
export function markMixed(value: string, dist: string | undefined): string {
  return dist !== undefined && typesOf(dist) > 1 ? dist : value;
}

/** The MHC class the lineage label of one cell reads as (`hla_lineage_context` of the package). */
export function lineageContext(label: string): "Class I" | "Class II" | "Unknown" {
  if (/(^|[^A-Za-z])CD8/i.test(label)) return "Class I";
  if (/(^|[^A-Za-z])CD4/i.test(label) || /treg/i.test(label)) return "Class II";
  return "Unknown";
}

/** The columns the data set itself annotates the network with, in its declared order (the lineage column, then the grouping columns). */
export function annotationColumns(h: Hla, net: Network): string[] {
  const out: string[] = [];
  for (const name of [...(h.lineage_column === null ? [] : [h.lineage_column]), ...Object.keys(h.color_levels)]) {
    if (name === "sample" || out.includes(name) || !net.table.has(name) || !net.table.has(`${name}_dist`)) continue;
    out.push(name);
  }
  return out;
}

/**
 * The number of the motif of every shown node, the way the package numbers the components of the graph it draws: from 1,
 * in the order of the first node of each. Nodes that are not shown have 0.
 */
export function clusterNumbers(comp: Uint32Array, shown: Uint8Array): Int32Array {
  const out = new Int32Array(comp.length);
  const at = new Map<number, number>();
  for (let i = 0; i < comp.length; i++) {
    if (shown[i] !== 1) continue;
    const c = comp[i] as number;
    let k = at.get(c);
    if (k === undefined) {
      k = at.size + 1;
      at.set(c, k);
    }
    out[i] = k;
  }
  return out;
}

interface Column {
  name: string;
  numeric: boolean;
  text: (row: number) => string;
}

function assemble(grain: Grain, rows: number, columns: Column[]): NetTable {
  // a column whose name is taken by an earlier one is left out, the structural ones first
  const seen = new Set<string>();
  const keep = columns.filter((c) => (seen.has(c.name) ? false : (seen.add(c.name), true)));
  return {
    grain,
    columns: keep.map((c) => c.name),
    numeric: keep.map((c) => c.numeric),
    samples: keep.findIndex((c) => c.name === SAMPLES),
    rows,
    text: (column, row) => (keep[column] as Column).text(row),
  };
}

const col = (net: Network, name: string): readonly string[] | undefined => net.table.get(name);

/**
 * One row per shown node (HLA-020): CDR3, V, J, observations, motif cluster, MHC context, the annotations of the data
 * set, the samples and the sample of origin. `nodes` are the nodes of the rows, ascending; `clusters` the motif numbers.
 */
export function nodeTable(net: Network, h: Hla, nodes: Uint32Array, clusters: Int32Array, pair?: PairSides): NetTable {
  const at = (name: string) => col(net, name) ?? [];
  const columns: Column[] = [
    { name: "CDR3", numeric: false, text: (r) => at("cdr3")[nodes[r] as number] ?? "" },
    { name: "V", numeric: false, text: (r) => at("v_gene")[nodes[r] as number] ?? "" },
    { name: "J", numeric: false, text: (r) => at("j_gene")[nodes[r] as number] ?? "" },
    { name: unitWords(h).plural, numeric: true, text: (r) => String(net.count[nodes[r] as number]) },
    { name: "motif cluster", numeric: true, text: (r) => String(clusters[nodes[r] as number]) },
  ];
  if (pair !== undefined) columns.push({ name: SIDE, numeric: false, text: (r) => sideName(pair, pair.sides?.[nodes[r] as number] ?? 0) });
  if (col(net, "mhc_context") !== undefined) columns.push({ name: "MHC context", numeric: false, text: (r) => at("mhc_context")[nodes[r] as number] ?? "" });
  for (const name of annotationColumns(h, net)) {
    columns.push({ name, numeric: false, text: (r) => markMixed(at(name)[nodes[r] as number] ?? "", at(`${name}_dist`)[nodes[r] as number]) });
  }
  columns.push({ name: SAMPLES, numeric: false, text: (r) => at("samples_all")[nodes[r] as number] ?? "" });
  columns.push({ name: "sample origin", numeric: false, text: (r) => at("sample_origin")[nodes[r] as number] ?? "" });
  return assemble("node", nodes.length, columns);
}

/** The values of one column of the data set for a cell, as text; a column the data set does not have is not here. */
export interface CellColumns {
  has(name: string): boolean;
  text(name: string): Promise<(cell: number) => string>;
}

/**
 * One row per observation of a shown node (HLA-020): the sample, CDR3, V, J, MHC context and the annotations of the
 * data set. The CDR3 is the node's; the V and J genes are the node's too (a node with several says so), because a cell's
 * own V and J are not stored with the network. The sample, the lineage and the annotations are the cell's own where the
 * data set has the column, else the node's.
 */
export async function cellTable(net: Network, h: Hla, nodes: Uint32Array, reader: CellColumns, scope?: { side: Uint8Array; pair?: PairSides }): Promise<NetTable> {
  // the cells of a scope only: a node of the network of a scope keeps the cells of the others out of its rows
  const counted = (cellRow: number): boolean => scope === undefined || scope.side[cellRow] !== 0;
  let rows = 0;
  for (const i of nodes) for (let k = net.start[i] as number; k < (net.start[i + 1] as number); k++) if (counted(net.rows[k] as number)) rows++;
  const node = new Uint32Array(rows);
  const cell = new Uint32Array(rows);
  let at = 0;
  for (const i of nodes) {
    for (let k = net.start[i] as number; k < (net.start[i + 1] as number); k++) {
      if (!counted(net.rows[k] as number)) continue;
      node[at] = i;
      cell[at] = net.rows[k] as number;
      at++;
    }
  }
  const nodeText = (name: string): ((r: number) => string) => {
    const v = col(net, name) ?? [];
    const d = col(net, `${name}_dist`);
    return (r) => markMixed(v[node[r] as number] ?? "", d?.[node[r] as number]);
  };
  const own = async (name: string): Promise<((r: number) => string) | null> => {
    if (!reader.has(name)) return null;
    const text = await reader.text(name);
    return (r) => text(cell[r] as number);
  };
  const sample = (await own("sample")) ?? ((r: number) => col(net, "samples_all")?.[node[r] as number] ?? "");
  const columns: Column[] = [
    { name: "sample", numeric: false, text: sample },
    { name: "CDR3", numeric: false, text: (r) => col(net, "cdr3")?.[node[r] as number] ?? "" },
    { name: "V", numeric: false, text: nodeText("v_gene") },
    { name: "J", numeric: false, text: nodeText("j_gene") },
  ];
  if (scope?.pair !== undefined) {
    const pair = scope.pair;
    columns.push({ name: SIDE, numeric: false, text: (r) => sideName(pair, scope.side[cell[r] as number] as number) });
  }
  if (col(net, "mhc_context") !== undefined) {
    const lineage = h.lineage_column === null ? null : await own(h.lineage_column);
    const mhc = nodeText("mhc_context");
    columns.push({ name: "MHC context", numeric: false, text: lineage === null ? mhc : (r) => lineageContext(lineage(r)) });
  }
  for (const name of annotationColumns(h, net)) columns.push({ name, numeric: false, text: (await own(name)) ?? nodeText(name) });
  return assemble("cell", rows, columns);
}

// ---- looking at the rows: filter, sort, download ----

export interface Sorting {
  column: number;
  descending: boolean;
}

/** The rows that pass the filter of every column (a text the cell contains, in any case), in the order asked for. */
export function arrange(table: NetTable, filters: readonly string[], sorting: Sorting | null, search = ""): Uint32Array {
  const query = search.trim().toLowerCase();
  const wanted = filters.map((f) => f.trim().toLowerCase());
  const active = wanted.map((f, c) => (f === "" ? -1 : c)).filter((c) => c >= 0);
  let rows = new Uint32Array(table.rows);
  let n = 0;
  for (let r = 0; r < table.rows; r++) {
    if (!active.every((c) => table.text(c, r).toLowerCase().includes(wanted[c] as string))) continue;
    if (query && !table.columns.some((_, c) => table.text(c, r).toLowerCase().includes(query))) continue;
    rows[n++] = r;
  }
  rows = rows.slice(0, n);
  if (sorting !== null && sorting.column >= 0 && sorting.column < table.columns.length) {
    const c = sorting.column;
    const sign = sorting.descending ? -1 : 1;
    if (table.numeric[c] === true) {
      const key = Float64Array.from(rows, (r) => Number(table.text(c, r)));
      const order = Uint32Array.from(rows.keys()).sort((a, b) => sign * ((key[a] as number) - (key[b] as number)) || a - b);
      rows = Uint32Array.from(order, (k) => rows[k] as number);
    } else {
      const key = Array.from(rows, (r) => table.text(c, r));
      const order = Uint32Array.from(rows.keys()).sort((a, b) => sign * (key[a] === key[b] ? 0 : (key[a] as string) < (key[b] as string) ? -1 : 1) || a - b);
      rows = Uint32Array.from(order, (k) => rows[k] as number);
    }
  }
  return rows;
}

const csvField = (s: string): string => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** The rows as a CSV file: a header line, then the full text of every cell, empty where the cell is empty; a table with no rows is the header alone. */
export function toCsv(table: NetTable, rows: ArrayLike<number>): string {
  const lines = [table.columns.map(csvField).join(",")];
  for (let k = 0; k < rows.length; k++) {
    const r = rows[k] as number;
    lines.push(table.columns.map((_, c) => csvField(table.text(c, r))).join(","));
  }
  return `${lines.join("\n")}\n`;
}

/** `hla_network_node.csv` or `hla_network_cell.csv` (HLA-022). */
export const csvName = (grain: Grain): string => `hla_network_${grain}.csv`;
