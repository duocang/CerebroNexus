// What the tests of the statistics pages stand on: the numeric references of the
// old implementation (tests/reference/stats) and the sample data sets, where
// they are on this machine.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");

/** The folder with `<name>.cnx`: `CNX_E2E_CNX`, else the usual place; `null` when there is none. */
export function sampleFolder(): string | null {
  const wanted = [process.env.CNX_E2E_CNX, "C:/Users/wangx/Projects/data/large-examples/cnx", "/mnt/c/Users/wangx/Projects/data/large-examples/cnx"];
  return wanted.find((d): d is string => d !== undefined && d !== "" && existsSync(d)) ?? null;
}

/** The folder of `<name>.cnx` if the data set is on this machine. */
export function sampleDataset(name: string): string | null {
  const folder = sampleFolder();
  return folder !== null && existsSync(path.join(folder, `${name}.cnx`)) ? folder : null;
}

/** One page of the reference of a data set: `tests/reference/stats/<name>/<page>`. */
export function referenceOf(name: string, page: string): Record<string, unknown> {
  const file = path.join(ROOT, "tests", "reference", "stats", name, `${page}.json`);
  return JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
}

/** The numbers of a column the reference keeps as data (up to 400 rows). */
export function referenceColumn(table: Record<string, unknown>, column: string): unknown[] {
  const data = table.data as Record<string, unknown[]> | undefined;
  if (data === undefined) throw new Error(`the reference holds only the head of this table`);
  return data[column] ?? [];
}
