// A worker for the tests: the worker bundle of the store, on a node thread.
import { parentPort } from "node:worker_threads";
import { serve } from "@cnx/store/worker-core";
import type { Port } from "@cnx/store/worker-core";

const port = parentPort;
if (port === null) throw new Error("this file is a worker");

const adapter: Port = {
  postMessage: (message, transfer) => port.postMessage(message, transfer as unknown as never[]),
  onmessage: null,
};
port.on("message", (data) => adapter.onmessage?.({ data }));
serve(adapter);
