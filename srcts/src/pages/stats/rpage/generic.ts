// What an R-hosted page that is not a table page shows (Immune repertoire, HLA,
// Extra material, Gene ID conversion, About), read from the page itself: every
// control R wrote, every sentence, every figure and every table. The probe
// takes its numbers from here, so it says what a person would see.
import { tableOf, type TableState } from "./read";

export interface ControlState {
  type: "select" | "checkbox" | "radio" | "number" | "text";
  /** The value shown; for a multiple select, the values chosen. */
  value: string | boolean | string[] | null;
  choices?: string[];
}

export interface FigureState {
  /** The traces plotly holds: type, name and number of points. */
  traces: { type: string; name: string; n: number }[];
  /** The sentence written on the figure when there is nothing to draw. */
  message: string;
}

export interface BlockState {
  kind: string;
  ready: boolean;
  controls: Record<string, ControlState>;
  texts: Record<string, string>;
  figures: Record<string, FigureState>;
  tables: Record<string, TableState>;
  downloads: string[];
}

const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const visible = (el: Element | null): boolean => el !== null && (el as HTMLElement).getClientRects().length > 0;

interface PlotlyDiv extends HTMLElement {
  data?: { type?: string; name?: string; x?: ArrayLike<unknown>; y?: ArrayLike<unknown> }[];
  layout?: { annotations?: { text?: string }[] };
}

function figureOf(el: PlotlyDiv): FigureState {
  const traces = (el.data ?? []).map((t) => ({ type: t.type ?? "scatter", name: t.name ?? "", n: t.x?.length ?? t.y?.length ?? 0 }));
  // a figure with nothing to draw says why in its one annotation
  const note = (el.layout?.annotations ?? []).map((a) => a.text ?? "").join(" ");
  return { traces, message: traces.every((t) => t.n === 0) ? note.replace(/\s+/g, " ").trim() : "" };
}

function controlsOf(root: ParentNode, prefix: string): Record<string, ControlState> {
  const out: Record<string, ControlState> = {};
  for (const el of Array.from(root.querySelectorAll<HTMLSelectElement | HTMLInputElement>("select, input"))) {
    const named = el instanceof HTMLInputElement && el.type === "radio" ? el.name : el.id;
    if (!named.startsWith(prefix) || !visible(el.closest(".shiny-input-container") ?? el)) continue;
    const id = el.id.slice(prefix.length);
    if (el instanceof HTMLSelectElement) {
      const choices = Array.from(el.options).map((o) => o.value);
      const value = el.multiple ? Array.from(el.selectedOptions).map((o) => o.value) : el.value;
      out[id] = { type: "select", value, choices };
    } else if (el.type === "checkbox") {
      out[id] = { type: "checkbox", value: el.checked };
    } else if (el.type === "radio") {
      // a group of radios is one control: its id is the group's name
      const name = el.name.startsWith(prefix) ? el.name.slice(prefix.length) : el.name;
      const group = out[name] ?? { type: "radio", value: null, choices: [] };
      group.choices?.push(el.value);
      if (el.checked) group.value = el.value;
      out[name] = group;
    } else if (el.type === "number") {
      out[id] = { type: "number", value: el.value };
    } else if (el.type === "text") {
      out[id] = { type: "text", value: el.value };
    }
  }
  return out;
}

export function readBlock(page: string): BlockState {
  const root = document.getElementById(`cnx-stat-${page}`);
  const none: BlockState = { kind: page, ready: false, controls: {}, texts: {}, figures: {}, tables: {}, downloads: [] };
  if (root === null) return none;
  const prefix = `${page}-`;
  const texts: Record<string, string> = {};
  for (const el of Array.from(root.querySelectorAll(".shiny-text-output"))) {
    if (el.id.startsWith(prefix)) texts[el.id.slice(prefix.length)] = text(el);
  }
  const figures: Record<string, FigureState> = {};
  for (const el of Array.from(root.querySelectorAll<PlotlyDiv>(".js-plotly-plot"))) {
    const host = el.closest(".shiny-plot-output, .plotly, .html-widget") ?? el;
    const id = (host.id || el.id).replace(prefix, "");
    if (visible(el)) figures[id] = figureOf(el);
  }
  const tables: Record<string, TableState> = {};
  for (const el of Array.from(root.querySelectorAll("[id$='-table']"))) {
    const base = el.id.slice(0, -"-table".length);
    const table = tableOf(root, base);
    if (table !== null) tables[base === page ? "table" : base.slice(prefix.length)] = table;
  }
  // an output under a hidden control is held back by Shiny and stays "recalculating"; only what is shown counts
  const working = Array.from(root.querySelectorAll(".recalculating")).some((el) => visible(el));
  const busy = document.documentElement.classList.contains("shiny-busy") || working;
  const controls = controlsOf(root, prefix);
  return {
    kind: page,
    ready: !busy && (Object.keys(controls).length > 0 || Object.keys(texts).length > 0),
    controls,
    texts,
    figures,
    tables,
    downloads: Array.from(root.querySelectorAll("a.shiny-download-link")).filter(visible).map((a) => text(a)),
  };
}
