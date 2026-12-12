// Entry of the worker bundle (`store-worker.js`).
import { serve } from "./worker-core";
import type { Port } from "./worker-core";

serve(self as unknown as Port);
