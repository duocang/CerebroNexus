import type { VNode } from "preact";
import { useState } from "preact/hooks";

function isPublicAddress(text: string): boolean {
  try {
    const url = new URL(text);
    return /^https?:\/\//i.test(text) && !!url.hostname && !url.username && !url.password &&
      !/[?#\s]/.test(text);
  } catch {
    return false;
  }
}

export function ImageSource({ taken, folder, remote, hosts, setHosts }: {
  hosts: string[]; setHosts: (hosts: string[]) => void;
  taken: string[]; folder: (label: string) => void; remote: (label: string, url: string) => void;
}): VNode {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const label = name.trim();
  const url = address.trim();
  const conflict = taken.includes(label);
  const valid = isPublicAddress(url);
  const host = valid ? new URL(url).hostname : "";
  const allowed = hosts.some(entry => entry.toLowerCase() === host);
  return <details class="bld-panel" data-image-source>
    <summary>Image folder or web address</summary>
    <label class="bld-field">Image label<input value={name} onInput={e => setName(e.currentTarget.value)}/></label>
    {conflict && <p role="alert">This section already has a picture with that name.</p>}
    <button type="button" disabled={!label || conflict} onClick={() => folder(label)}>Choose TIFF or OME-Zarr folder</button>
    <label class="bld-field">Remote image URL<input type="url" value={address} onInput={e => setAddress(e.currentTarget.value)}/></label>
    <p class="bld-hint">The address is saved in the exported dataset. Use an allowed host. The viewer needs a network connection.</p>
    {url && !valid && <p role="alert">Use an HTTP or HTTPS address without credentials, query parameters or fragments.</p>}
    {host && !allowed && <button type="button" onClick={() => setHosts([...hosts, host])}>Allow {host} for this app</button>}
    {hosts.map(h => <button key={h} type="button" onClick={() => setHosts(hosts.filter(x => x !== h))}>Remove host {h}</button>)}
    <button type="button" disabled={!allowed || !valid || !label || conflict} onClick={() => remote(label, url)}>Add remote image</button>
  </details>;
}
