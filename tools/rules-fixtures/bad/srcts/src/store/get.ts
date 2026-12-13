import { x } from "../state/model";
export const get = (u: string) => fetch(u);
export const load = (b: BufferSource) => WebAssembly.instantiate(b);
