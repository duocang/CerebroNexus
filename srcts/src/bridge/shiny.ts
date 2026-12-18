// The one place that touches the global `Shiny` object.
import type { ShinyPort } from "./bridge";

interface ShinyOutputBinding<T> {
  find(scope: unknown): ArrayLike<HTMLElement>;
  getId(el: HTMLElement): string;
  renderValue(el: HTMLElement, value: T): void;
  renderError(el: HTMLElement, error: { message?: string }): void;
}

interface ShinyGlobal {
  OutputBinding?: new <T>() => ShinyOutputBinding<T>;
  outputBindings?: { register(binding: unknown, name: string): void };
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

/** Sends a form input using Shiny's normal batching and duplicate suppression. */
export function setShinyInput(name: string, value: unknown): void {
  if (typeof Shiny !== "undefined") Shiny.setInputValue(name, value);
}

export function registerShinyOutput<T>(
  name: string,
  selector: string,
  renderValue: ShinyOutputBinding<T>["renderValue"],
  renderError: ShinyOutputBinding<T>["renderError"],
): void {
  if (typeof Shiny === "undefined" || !Shiny.OutputBinding || !Shiny.outputBindings) return;
  const binding = new Shiny.OutputBinding<T>();
  binding.find = (scope) => {
    const s = scope as { find?: (sel: string) => ArrayLike<HTMLElement>; querySelectorAll?: (sel: string) => ArrayLike<HTMLElement> };
    return s.find?.(selector) ?? s.querySelectorAll?.(selector) ?? [];
  };
  binding.getId = (el) => el.id;
  binding.renderValue = renderValue;
  binding.renderError = renderError;
  Shiny.outputBindings.register(binding, name);
}
