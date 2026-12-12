// Entry of the worker bundle (`pick-worker.js`).
import { servePick } from "./worker-core";
import type { Port } from "./worker-core";

servePick(self as unknown as Port);
