// Sending a file the user chose in the browser to R (spec 6.8). The file goes
// in pieces to the address R handed out for this page (`bld_state.upload`), so
// that a large file does not have to fit in one request and the page can say
// how far it is. Plain XHR: `fetch` belongs to the store module.
import { BridgeError } from "./bridge";

/** The size of one piece. */
export const UPLOAD_PIECE = 8 * 1024 * 1024;

export interface UploadHooks {
  /** Bytes R has stored so far. */
  onProgress?: ((sent: number, size: number) => void) | undefined;
  /** `picture`: the file is a picture of a section, not a data set; R keeps it in `sources/` and says its name. */
  purpose?: "picture" | undefined;
}

interface PieceReply {
  ok: boolean;
  error: string | null;
  /** Where R put the file (`sources/<name>`), for the pictures; `null` for a data set. */
  path: string | null;
}

function sendPiece(url: string, body: Blob): Promise<PieceReply> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.responseType = "text";
    xhr.onerror = () => reject(new BridgeError("the connection to R was lost while the file was sent"));
    xhr.onload = () => {
      try {
        const reply = JSON.parse(xhr.responseText) as Partial<PieceReply>;
        resolve({ ok: reply.ok === true && xhr.status < 300, error: typeof reply.error === "string" ? reply.error : null, path: typeof reply.path === "string" ? reply.path : null });
      } catch {
        resolve({ ok: false, error: `R answered the upload with status ${xhr.status}`, path: null });
      }
    };
    xhr.send(body);
  });
}

const uploadId = (): string => {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
};

/** Send `file` to `url` piece by piece; rejects with R's reason when R refuses it. Resolves with where R kept a picture, `null` for a data set. */
export async function uploadFile(url: string, file: File, hooks: UploadHooks = {}): Promise<string | null> {
  const id = uploadId();
  const size = file.size;
  let offset = 0;
  let path: string | null = null;
  do {
    const end = Math.min(size, offset + UPLOAD_PIECE);
    const query = new URLSearchParams({ id, name: file.name, offset: String(offset) });
    if (offset === 0) query.set("size", String(size));
    if (end >= size) query.set("done", "1");
    if (hooks.purpose !== undefined) query.set("purpose", hooks.purpose);
    const reply = await sendPiece(`${url}&${query.toString()}`, file.slice(offset, end));
    if (!reply.ok) throw new BridgeError(reply.error ?? `${file.name} was not accepted`);
    path = reply.path;
    offset = end;
    hooks.onProgress?.(offset, size);
  } while (offset < size);
  return path;
}
