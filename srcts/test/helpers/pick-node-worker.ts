// A worker for the tests: the picking worker bundle, on a node thread.
import { parentPort } from "node:worker_threads";
import { servePick } from "@cnx/interact";
import type { Port } from "@cnx/interact";

const port = parentPort;
if (port === null) throw new Error("this file is a worker");

const adapter: Port = {
  postMessage: (message, transfer) => port.postMessage(message, transfer as unknown as never[]),
  onmessage: null,
};
port.on("message", (data) => adapter.onmessage?.({ data }));
servePick(adapter);
