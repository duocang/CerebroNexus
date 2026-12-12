import { decodeJson } from "./arrays";
import { ProtocolError } from "./dtype";
import type { Manifest } from "./manifest.gen";

export type { Manifest } from "./manifest.gen";

/** The version of the format this front end reads. */
export const FORMAT_VERSION = 1;

/**
 * The manifest of a data set from the bytes of `manifest.json`. A data set of
 * another version is refused, not read (spec 4.2).
 */
export function parseManifest(bytes: Uint8Array): Manifest {
  return checkManifest(decodeJson(bytes));
}

/** The same for a manifest that is already parsed. */
export function checkManifest(json: unknown): Manifest {
  const m = json as { format?: unknown; version?: unknown } | null;
  if (m === null || typeof m !== "object" || m.format !== "cnx") {
    throw new ProtocolError("this is not a CNX data set");
  }
  if (m.version !== FORMAT_VERSION) {
    throw new ProtocolError(
      `this data set is version ${String(m.version)} of the CNX format and this viewer reads version ${FORMAT_VERSION}: export it again with the current version`,
    );
  }
  return m as unknown as Manifest;
}
