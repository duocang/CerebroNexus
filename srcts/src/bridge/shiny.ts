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
  bindAll?(scope: Document): void;
  shinyapp?: { isConnected(): boolean };
  addCustomMessageHandler(name: string, handler: (payload: unknown) => void): void;
  setInputValue(name: string, value: unknown, options?: { priority?: "event" | "immediate" | "deferred" }): void;
}
declare const Shiny: ShinyGlobal;

interface JQueryLike {
  (target: Document): { on(event: string, handler: () => void): void };
  holdReady?(hold: boolean): void;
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

/** Public Projection can draw before loading the scripts that start its R session. */
export function viewerShiny(doc: Document, beforeReady: () => void = () => undefined): { port: ShinyPort; start?(): void } {
  const { content } = doc.querySelector<HTMLTemplateElement>("#cnx-shiny-dependencies") ?? {};
  if (content === undefined) {
    beforeReady();
    // The Viewer module can load after Shiny has already bound the page.
    // Bind the output the native table registration just added.
    if (typeof Shiny !== "undefined") Shiny.bindAll?.(doc);
    return { port: shinyPort(doc) };
  }

  const tags = Array.from(content.children);
  const anchor = doc.head.querySelector('link[href="cnx-web/viewer.css"]');
  const handlers: Array<(port: ShinyPort) => void> = [];
  const disconnects: Array<() => void> = [];
  const inputs: Array<[string, unknown]> = [];
  let latestView: { value: unknown } | undefined;
  let bound: ShinyPort | undefined;
  let live: ShinyPort | undefined;
  let started = false;

  async function load(): Promise<void> {
    let releaseReady: (() => void) | undefined;
    try {
      for (const tag of tags) {
        if (tag.tagName !== "SCRIPT" || (tag.getAttribute("type") ?? "").startsWith("application/")) {
          doc.head.insertBefore(tag.cloneNode(true), anchor);
          continue;
        }
        // Scripts cloned from a template do not run. Re-create them in
        // dependency order and hold jQuery's ready callbacks until all are in.
        const script = doc.createElement("script");
        for (const attr of tag.attributes) script.setAttribute(attr.name, attr.value);
        script.textContent = tag.textContent;
        const wait = script.hasAttribute("src") || script.type === "module"
          ? new Promise<void>((resolve, reject) => {
            script.onload = () => resolve();
            script.onerror = () => reject(new Error(`The Viewer could not load ${script.src}`));
          })
          : undefined;
        doc.head.insertBefore(script, anchor);
        await wait;
        if (releaseReady === undefined) {
          const jq = (globalThis as { jQuery?: JQueryLike }).jQuery;
          if (jq?.holdReady !== undefined) {
            jq.holdReady(true);
            releaseReady = () => jq.holdReady?.(false);
          }
        }
      }
      beforeReady();
      const port = shinyPort(doc);
      bound = port;
      for (const register of handlers.splice(0)) register(port);
      // The connected event runs before Shiny sends its initialization
      // message. Flush on the next microtask, once that message is queued.
      const activate = () => queueMicrotask(() => {
        if (live !== undefined || !port.connected?.()) return;
        live = port;
        if (latestView !== undefined) port.send("cnx_view", latestView.value);
        for (const [name, value] of inputs.splice(0)) port.send(name, value);
        latestView = undefined;
      });
      port.onConnect(activate);
      if (port.connected?.()) activate();
    } catch (error) {
      for (const notify of disconnects) notify();
      throw error;
    } finally {
      releaseReady?.();
    }
  }

  const start = () => {
    if (started) return;
    started = true;
    clearTimeout(deadline);
    void load().catch((error: unknown) => console.error(error));
  };
  // An unavailable or failed plot must not prevent the session from starting.
  const deadline = setTimeout(start, 4000);
  const defer = (register: (port: ShinyPort) => void) => {
    if (bound === undefined) handlers.push(register);
    else register(bound);
  };
  return {
    port: {
      onMessage: (name, handler) => defer((port) => port.onMessage(name, handler)),
      onConnect: (cb) => defer((port) => port.onConnect(cb)),
      onDisconnect(cb) {
        disconnects.push(cb);
        defer((port) => port.onDisconnect(cb));
      },
      connected: () => live?.connected?.() ?? false,
      send(name, value) {
        if (live !== undefined) live.send(name, value);
        else if (name === "cnx_view") latestView = { value };
        else {
          inputs.push([name, value]);
          start();
        }
      },
    },
    start,
  };
}
