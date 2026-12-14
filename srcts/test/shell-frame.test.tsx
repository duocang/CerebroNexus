// @vitest-environment happy-dom
// VP-05: the frame is the old Viewer's: the logo and version, the menu with its icons, Preferences,
// the collapse tab, the notice that goes by itself, and the info button of a page that R writes.
import { act } from "preact/test-utils";
import { render } from "preact";
import { useEffect } from "preact/hooks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { canvas2dOnly } from "@cnx/render";
import type { Signal } from "@preact/signals";
import { Catalog } from "@cnx/dataset";
import type { DatasetEntry } from "@cnx/protocol";
import type { Store } from "@cnx/store";
import { ShellView } from "../src/pages/shell/shell";
import { createShell } from "../src/pages/shell/state";
import { installInfoHook } from "../src/pages/shell/infohook";
import { PAGE_ICONS } from "../src/pages/shell/sidebar";
import { PAGES } from "../src/pages/shell/pages";

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const entry: DatasetEntry = { key: "full", label: "Full", fingerprint: "cnx1-f", base_url: "http://x/full" };
const store = { get: () => Promise.resolve({ format: "cnx", version: 1, pages: ["projection"] }), stats: () => ({}), clear: () => undefined, close: () => undefined } as unknown as Store;

let host: HTMLElement | null = null;
afterEach(() => {
  if (host !== null) render(null, host);
  host?.remove();
  host = null;
  vi.useRealTimers();
  document.body.innerHTML = "";
});

async function mount(logo?: string): Promise<{ el: HTMLElement; shell: ReturnType<typeof createShell> }> {
  const catalog = new Catalog(store);
  const shell = createShell(catalog);
  host = document.createElement("div");
  document.body.append(host);
  act(() => render(<ShellView shell={shell} title="CerebroNexus" version="9.0.0" {...(logo === undefined ? {} : { logo })} components={{}} open={() => catalog.current()} />, host as HTMLElement));
  act(() => shell.setEntries([entry]));
  await flush();
  return { el: host, shell };
}

describe("the sidebar", () => {
  it("writes the logo with the version after a v, and the title when there is no logo", async () => {
    const { el } = await mount('<svg id="mark"></svg>');
    expect(el.querySelector(".cnx-logo #mark")).not.toBeNull();
    expect(el.querySelector(".cnx-version")?.textContent).toBe("v9.0.0");
    render(null, host as HTMLElement);
    host?.remove();
    const plain = await mount();
    expect(plain.el.querySelector(".cnx-brand strong")?.textContent).toBe("CerebroNexus");
  });

  it("gives every page of the menu its glyph", async () => {
    for (const p of PAGES) expect(PAGE_ICONS[p.id], p.id).toBeDefined();
    const { el } = await mount();
    const first = el.querySelector("nav button[data-page='data_info']") as HTMLElement;
    expect(first.querySelector("svg.cnx-icon")).not.toBeNull();
    // the glyphs are written once into the page for the markup that R writes
    expect(el.querySelector("symbol#cnx-icon-tag")).not.toBeNull();
  });

  it("keeps Preferences at its foot: the switches change what the shell holds for every page", async () => {
    const { el, shell } = await mount();
    const pref = el.querySelector(".cnx-preferences") as HTMLElement;
    expect(pref.querySelector(".cnx-preferences-heading")?.textContent).toBe("Preferences");
    // "Show all panels" is for a browser without a GPU (this test's DOM has none)
    expect([...pref.querySelectorAll(".cnx-switch")].map((s) => (s as HTMLElement).dataset.switch)).toEqual(["GPU acceleration", "Show all panels", "Cell tooltips", "Highest expression on top"]);
    expect(shell.prefs.tooltips.value).toBe(true);
    act(() => (pref.querySelector(".cnx-switch[data-switch='Cell tooltips'] input") as HTMLElement).click());
    expect(shell.prefs.tooltips.value).toBe(false);
    expect(shell.prefs.highestOnTop.value).toBe(true);
  });

  it("draws on a 2D canvas when GPU acceleration is off, and draws the open page again", async () => {
    const catalog = new Catalog(store);
    const shell = createShell(catalog);
    let made = 0;
    const Page = () => {
      useEffect(() => {
        made += 1;
      }, []);
      return <p>page</p>;
    };
    host = document.createElement("div");
    document.body.append(host);
    act(() => render(<ShellView shell={shell} title="CerebroNexus" components={{ data_info: Page }} open={() => catalog.current()} />, host as HTMLElement));
    act(() => shell.setEntries([entry]));
    await flush();
    expect(made).toBe(1);
    expect(canvas2dOnly()).toBe(false);
    act(() => (host?.querySelector(".cnx-switch[data-switch='GPU acceleration'] input") as HTMLElement).click());
    expect(shell.prefs.gpu.value).toBe(false);
    expect(canvas2dOnly()).toBe(true);
    expect(made).toBe(2);
    act(() => (host?.querySelector(".cnx-switch[data-switch='GPU acceleration'] input") as HTMLElement).click());
    expect(canvas2dOnly()).toBe(false);
    expect(made).toBe(3);
  });

  it("folds away with the tab at its edge, and opens again", async () => {
    const { el } = await mount();
    const shellEl = el.querySelector(".cnx-shell") as HTMLElement;
    const tab = el.querySelector(".cnx-collapse-tab") as HTMLElement;
    expect(shellEl.dataset.collapsed).toBeUndefined();
    act(() => tab.click());
    expect(shellEl.dataset.collapsed).toBe("true");
    expect(tab.getAttribute("aria-expanded")).toBe("false");
    act(() => tab.click());
    expect(shellEl.dataset.collapsed).toBeUndefined();
  });
});

describe("the notice", () => {
  it("goes by itself after six seconds, but the one about a wrong link stays", async () => {
    const { el, shell } = await mount();
    const notice = shell.notice as Signal<string | null>;
    vi.useFakeTimers();
    act(() => {
      notice.value = "This dataset has a single view. Showing Projection.";
    });
    expect(el.querySelector(".cnx-notice")).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(6100);
    });
    expect(el.querySelector(".cnx-notice")).toBeNull();
    act(() => {
      notice.value = 'The link names the dataset "x", which this app does not have, so another dataset is shown. Links use the dataset id, not the file name.';
    });
    act(() => {
      vi.advanceTimersByTime(60000);
    });
    expect(el.querySelector(".cnx-notice")).not.toBeNull();
  });
});

describe("the info button of a page that R writes", () => {
  it("opens a dialog with the plain text, or with a copy of the element named", () => {
    document.body.innerHTML =
      '<button id="a" data-cnx-info data-cnx-title="Plain" data-cnx-body="One.\n\nTwo.">info</button><button id="b" data-cnx-info data-cnx-title="Rich" data-cnx-body-id="rich">info</button><div id="rich" hidden><p>Rich <b>text</b></p></div>';
    const stop = installInfoHook(document);
    act(() => (document.getElementById("a") as HTMLElement).click());
    expect(document.querySelector("dialog h2")?.textContent).toBe("Plain");
    expect([...document.querySelectorAll("dialog p")].map((p) => p.textContent)).toEqual(["One.", "Two."]);
    act(() => (document.querySelector(".cnx-dialog-close") as HTMLElement).click());
    expect(document.querySelector("dialog")).toBeNull();
    act(() => (document.getElementById("b") as HTMLElement).click());
    expect(document.querySelector("dialog h2")?.textContent).toBe("Rich");
    expect(document.querySelector("dialog p b")?.textContent).toBe("text");
    // what R wrote is copied, not moved
    expect(document.querySelector("#rich b")).not.toBeNull();
    stop();
  });
});

describe("the top of Data info", () => {
  it("has the title, the author's welcome or the usual line, and the upload where the app takes one", async () => {
    const { Top, WELCOME_CLOSED, WELCOME_OPEN } = await import("../src/pages/stats/datainfo/datainfo");
    host = document.createElement("div");
    document.body.append(host);
    act(() => render(<Top welcome={undefined} uploadSlot={null} />, host as HTMLElement));
    expect(host.querySelector("h1")?.textContent).toBe("Data info");
    expect(host.querySelector(".cnx-welcome")?.textContent).toBe(WELCOME_CLOSED);
    expect(host.querySelector(".cnx-load")).toBeNull();
    const slot = document.createElement("div");
    slot.textContent = "file input";
    act(() => render(<Top welcome="<p>Hello <b>you</b></p>" uploadSlot={slot} />, host as HTMLElement));
    expect(host.querySelector(".cnx-welcome b")?.textContent).toBe("you");
    expect(host.querySelector(".cnx-load h2")?.textContent).toBe("Load data");
    expect(host.querySelector(".cnx-load")?.contains(slot)).toBe(true);
    act(() => render(<Top welcome={undefined} uploadSlot={slot} />, host as HTMLElement));
    expect(host.querySelector(".cnx-welcome")?.textContent).toBe(WELCOME_OPEN);
  });
});

describe("Colour management", () => {
  it("lists the grouping columns and the cell cycle column, once", async () => {
    const { colourColumns } = await import("../src/pages/colours/colours");
    const m = (groups: string[], cycle: string | null, kinds: Record<string, string>) =>
      ({ groups: { columns: groups, main_group: null, cell_cycle: cycle }, meta: Object.entries(kinds).map(([name, kind]) => ({ name, kind })) }) as never;
    expect(colourColumns(m(["a", "b"], "phase", { a: "categorical", b: "categorical", phase: "categorical" }))).toEqual(["a", "b", "phase"]);
    expect(colourColumns(m(["a", "phase"], "phase", { a: "categorical", phase: "categorical" }))).toEqual(["a", "phase"]);
    expect(colourColumns(m(["a"], "phase", { a: "categorical", phase: "numeric" }))).toEqual(["a"]);
    expect(colourColumns(m(["a"], null, { a: "categorical" }))).toEqual(["a"]);
  });

  it("shows a colour as a chip and its code, and opens the swatches of one colour at a time", async () => {
    const { ColorField } = await import("@cnx/ui");
    const onChange = vi.fn();
    host = document.createElement("div");
    document.body.append(host);
    act(() =>
      render(
        <div>
          <ColorField label="T cells" value="#e41a1c" swatches={["#e41a1c", "#377eb8"]} onChange={onChange} />
          <ColorField label="B cells" value="#377eb8" swatches={["#e41a1c", "#377eb8"]} onChange={onChange} />
        </div>,
        host as HTMLElement,
      ),
    );
    const buttons = [...host.querySelectorAll<HTMLElement>(".cnx-color-button")];
    expect(buttons.map((b) => b.textContent)).toEqual(["#e41a1c", "#377eb8"]);
    expect(host.querySelectorAll(".cnx-swatch")).toHaveLength(0);
    act(() => (buttons[0] as HTMLElement).click());
    expect(host.querySelectorAll(".cnx-swatch")).toHaveLength(2);
    act(() => (host?.querySelector(".cnx-swatch:last-child") as HTMLElement).click());
    expect(onChange).toHaveBeenCalledWith("#377eb8");
    // a press anywhere else closes it, and so opening another one closes the first
    act(() => {
      (buttons[1] as HTMLElement).dispatchEvent(new Event("pointerdown", { bubbles: true }));
      (buttons[1] as HTMLElement).click();
    });
    expect(host.querySelectorAll(".cnx-color-pop")).toHaveLength(1);
    expect(host.querySelector(".cnx-color-pop")?.parentElement?.textContent).toContain("B cells");
  });
});
