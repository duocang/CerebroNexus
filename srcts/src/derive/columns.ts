// The columns the derived quantities read, as the store hands them over.

export type Codes = Uint8Array | Uint16Array | Uint32Array;
export type Numbers = Float32Array | Int32Array;

export interface CategoricalColumn {
  kind: "categorical";
  codes: Codes;
  nLevels: number;
}

export interface NumericColumn {
  kind: "numeric";
  values: Numbers;
}

export type Column = CategoricalColumn | NumericColumn;

/** The columns that are loaded, by name. */
export type Columns = ReadonlyMap<string, Column>;

export class DeriveError extends Error {
  override name = "DeriveError";
}
