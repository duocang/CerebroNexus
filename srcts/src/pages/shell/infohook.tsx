// The "info" button of a page that R writes (no Preact around it): a button
// with `data-cnx-info` opens the same dialog the pages of the Viewer use. Its
// title is `data-cnx-title`; its text is the content of the element named by
// `data-cnx-body-id` (a <template> or a hidden element, copied as nodes, never
// parsed again), or else the plain text of `data-cnx-body`.
import type { VNode } from "preact";
import { render } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { Dialog, paragraphs } from "@cnx/ui";

function Copied({ source }: { source: Element }): VNode {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const into = host.current;
    if (into === null) return;
    const from = source instanceof HTMLTemplateElement ? source.content : source;
    into.replaceChildren(...[...from.childNodes].map((n) => n.cloneNode(true)));
  }, [source]);
  return <div ref={host} class="cnx-info-rich" />;
}

/** Listens on the document for such a button; returns the function that stops it. */
export function installInfoHook(doc: Document): () => void {
  const on = (e: Event): void => {
    const button = (e.target as Element | null)?.closest<HTMLElement>("button[data-cnx-info]");
    if (button === null || button === undefined) return;
    e.preventDefault();
    const bodyId = button.dataset.cnxBodyId;
    const source = bodyId === undefined ? null : doc.getElementById(bodyId);
    const host = doc.createElement("div");
    doc.body.append(host);
    const close = (): void => {
      render(null, host);
      host.remove();
      button.focus();
    };
    render(
      <Dialog open title={button.dataset.cnxTitle ?? ""} onClose={close}>
        {source === null ? paragraphs(button.dataset.cnxBody ?? "") : <Copied source={source} />}
      </Dialog>,
      host,
    );
  };
  doc.addEventListener("click", on);
  return () => doc.removeEventListener("click", on);
}
