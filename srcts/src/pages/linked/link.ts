// The shared link of the Linked views page (LNK-083, LNK-084): the view as a
// compressed text in the fragment of the address, `#view=...`. A fragment is
// never sent to the server, so the link needs no server and a view of a private
// data set is not told to anyone but the person who opens the link. The text is
// the saved view without the barcodes, deflated and written in base64url.
import { countSelected } from "@cnx/state";
import { LINK_KEY } from "../shell/pages";
import { MAX_VIEW_BYTES, parseView, viewText, ViewError } from "./view";
import type { ViewDocument } from "./view";
import { applyView, factsOf, viewOf } from "./viewapply";
import type { LinkedSession } from "./session";

/** The longest fragment a link may have: a link longer than this is cut off by chat programs and mail. */
export const LINK_LIMIT = 8000;

function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new ViewError("The link is not valid: it is not made of base64 characters.");
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit: number): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  // a stream that is given nonsense fails on both ends: the reader below tells, so the writer's own failure is not a second one
  writer.write(bytes as unknown as BufferSource).then(() => writer.close()).catch(() => undefined);
  writer.closed.catch(() => undefined);
  const reader = stream.readable.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      reader.cancel().catch(() => undefined);
      throw new ViewError(`The link is not valid: it holds more than ${limit / 1024 / 1024} MB.`);
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The text of a view as the payload of a link. */
export async function encodeLink(text: string): Promise<string> {
  return toBase64Url(await pipe(new TextEncoder().encode(text), new CompressionStream("deflate-raw"), Number.MAX_SAFE_INTEGER));
}

/** The text a payload holds; a payload that is not one, or that expands past the size of a saved view, is an error. */
export async function decodeLink(payload: string): Promise<string> {
  const bytes = fromBase64Url(payload);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(await pipe(bytes, new DecompressionStream("deflate-raw"), MAX_VIEW_BYTES));
  } catch (e) {
    if (e instanceof ViewError) throw e;
    throw new ViewError("The link is not valid: its content cannot be unpacked.");
  }
}

export interface Link {
  url: string;
  withSelection: boolean;
  /** What was told about the selection when it could not go along, or `null`. */
  note: string | null;
}

/** Makes the link of the view as it is: `base` is the address of the page without a fragment. */
export async function makeLink(me: LinkedSession, base: string, limit = LINK_LIMIT): Promise<Link> {
  const doc = viewOf(me);
  const withSel = await encodeLink(viewText(doc, false));
  if (withSel.length <= limit) return { url: `${base}#${LINK_KEY}=${withSel}`, withSelection: doc.state.selection !== null, note: null };
  const count = doc.state.selection === null ? 0 : countSelected(doc.state.selection);
  const bare: ViewDocument = { ...doc, state: { ...doc.state, selection: null }, options: { ...doc.options, source: null } };
  const without = await encodeLink(viewText(bare, false));
  if (doc.state.selection === null || without.length > limit) {
    throw new ViewError(`The view is too large for a link (${without.length.toLocaleString("en-US")} characters; the limit is ${limit.toLocaleString("en-US")}). Save it as a file instead.`);
  }
  return { url: `${base}#${LINK_KEY}=${without}`, withSelection: false, note: `The selection of ${count.toLocaleString("en-US")} cells is too large for a link, so the link leaves it out. Save the view as a file to keep the selection.` };
}

/** Opens a link's payload on the page: the same checks as a saved view, and nothing changes when one fails. */
export async function openLink(me: LinkedSession, payload: string): Promise<ViewDocument> {
  const doc = parseView(await decodeLink(payload), factsOf(me));
  await applyView(me, doc);
  return doc;
}
