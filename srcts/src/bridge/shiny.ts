// The one place that touches the global `Shiny` object.
import type { ShinyPort } from "./bridge";

interface ShinyGlobal {
  shinyapp?: { isConnected(): boolean };
  addCustomMessageHandler(name: string, handler: (payload: unknown) => void): void;
  setInputValue(name: string, value: unknown, options?: { priority?: "event" | "immediate" | "deferred" }): void;
}
declare const Shiny: ShinyGlobal;

interface JQueryLike {
  (target: Document): { on(event: string, handler: () => void): void };
}

/** The bridge's view of the running Shiny session. Shiny announces the connection with jQuery events. */
export function shinyPort(doc: Document = document): ShinyPort {
  const jq = (globalThis as { jQuery?: JQueryLike }).jQuery;
  return {
    onMessage: (name, handler) => Shiny.addCustomMessageHandler(name, handler),
    send: (name, value) => Shiny.setInputValue(name, value, { priority: "event" }),
    onConnect: (cb) => jq?.(doc).on("shiny:connected", cb),
    onDisconnect: (cb) => jq?.(doc).on("shiny:disconnected", cb),
    connected: () => Shiny.shinyapp?.isConnected() === true,
  };
}
