// The columns of the metadata as text, read once each and kept: what the cell
// card and the table of selected cells show. A column is read when it is first
// asked for, not before.
import type { Manifest } from "@cnx/protocol";
import type { Dataset } from "@cnx/dataset";
import type { NumericColumn } from "@cnx/derive";
import { loadGroup, loadNumeric } from "./data";
import type { GroupData } from "./data";

/** A number as a person reads it: no trailing noise of 32-bit floats. */
export const shownNumber = (v: number): string => (Number.isFinite(v) ? String(Number(v.toPrecision(7))) : "NA");

/** A column as the table of selected cells filters, sorts and colours it. */
export type TypedColumn = { kind: "categorical"; codes: ArrayLike<number>; levels: readonly string[]; colors: readonly string[] } | { kind: "numeric"; values: ArrayLike<number> };

export class ColumnReader {
  private readonly groups = new Map<string, Promise<GroupData>>();
  private readonly numbers = new Map<string, Promise<NumericColumn>>();

  constructor(
    private readonly dataset: Dataset,
    readonly manifest: Manifest,
  ) {}

  group(name: string): Promise<GroupData> {
    let p = this.groups.get(name);
    if (p === undefined) {
      p = loadGroup(this.dataset, this.manifest, name);
      this.groups.set(name, p);
      p.catch(() => this.groups.delete(name));
    }
    return p;
  }

  number(name: string): Promise<NumericColumn> {
    let p = this.numbers.get(name);
    if (p === undefined) {
      p = loadNumeric(this.dataset, this.manifest, name);
      this.numbers.set(name, p);
      p.catch(() => this.numbers.delete(name));
    }
    return p;
  }

  /** The codes and colours of a grouping column, or the numbers of a numeric one; `null` for a column the data set does not have. */
  async typed(name: string): Promise<TypedColumn | null> {
    const c = this.manifest.meta.find((m) => m.name === name);
    if (c === undefined) return null;
    if (c.kind === "numeric") return { kind: "numeric", values: (await this.number(name)).values };
    const g = await this.group(name);
    return { kind: "categorical", codes: g.column.codes, levels: g.levels, colors: g.colors };
  }

  /** A function from row to text for one column, once the column is here. */
  async text(name: string): Promise<(row: number) => string> {
    const c = this.manifest.meta.find((m) => m.name === name);
    if (c === undefined) return () => "";
    if (c.kind === "numeric") {
      const values = (await this.number(name)).values;
      return (row) => shownNumber((values[row] as number) ?? Number.NaN);
    }
    const g = await this.group(name);
    return (row) => {
      const code = g.column.codes[row] as number;
      return g.naLevel !== null && code === g.naLevel ? "NA" : (g.levels[code] ?? "");
    };
  }

  /** The value of one row of a column, as text. */
  async value(name: string, row: number): Promise<string> {
    return (await this.text(name))(row);
  }
}
