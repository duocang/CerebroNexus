import { StoreError } from "./types";

export type Fetcher = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

export async function download(fetchFn: Fetcher, url: string, signal: AbortSignal): Promise<Uint8Array> {
  let res: Response;
  try {
    res = await fetchFn(url, { signal });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new StoreError(`${url}: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!res.ok) throw new StoreError(`${url}: HTTP ${res.status}`, res.status);
  return new Uint8Array(await res.arrayBuffer());
}
