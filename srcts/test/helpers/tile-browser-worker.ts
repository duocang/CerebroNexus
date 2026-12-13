// The store worker for the page of store-tile-browser.test.ts: the decoder of
// JPEG 2000 comes from the test's server (`__BASE__`), because a blob worker
// has no address of its own to look beside.
import { serve } from "@cnx/store/worker-core";
import type { Port } from "@cnx/store/worker-core";

declare const __BASE__: string;

serve(self as unknown as Port, {
  j2k: {
    script: async () => (await fetch(`${__BASE__}/j2k/openjpeg_decode.js`)).text(),
    wasm: async () => (await fetch(`${__BASE__}/j2k/openjpeg_decode.wasm`)).arrayBuffer(),
  },
});
