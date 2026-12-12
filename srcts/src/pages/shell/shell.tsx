// The frame around the pages: the sidebar (data set menu, page list), the notice
// and the place where the open page is drawn (SHL-201 to SHL-207, SHL-301,
// SHL-303). The pages themselves are given in `components`.
import type { ComponentChildren, VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Bridge, PageReport } from "@cnx/bridge";
import type { Dataset } from "@cnx/dataset";
import { applyTheme, Select, THEME_EVENT } from "@cnx/ui";
import type { ThemeMode } from "@cnx/ui";
import type { Shell } from "./state";

export interface PageProps {
  shell: Shell;
  /** The open data set; a page is shown only while there is one. */
  dataset: Dataset;
  /** The way to R; `null` where there is none (a test). */
  bridge: Bridge | null;
  /** The page tells the probe about itself here (`null` when it goes away). */
  report: (report: PageReport | null) => void;
}

export type PageComponent = (props: PageProps) => VNode | null;

export interface ShellViewProps {
  shell: Shell;
  title: string;
  version?: string;
  /** Page id to the component that draws it. A page with none shows a short note. */
  components: Readonly<Record<string, PageComponent>>;
  /** The datasets' current open one; the shell does not hold the handle itself. */
  open: () => Dataset | null;
  bridge?: Bridge | null;
  report?: (report: PageReport | null) => void;
  /** R's file input, when the app lets visitors upload; the Load data page shows it. */
  uploadSlot?: HTMLElement | null;
}

function UploadHost({ slot }: { slot: HTMLElement }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const where = host.current;
    if (where === null) return;
    where.append(slot);
    slot.hidden = false;
    return () => {
      slot.hidden = true;
      document.body.append(slot);
    };
  }, [slot]);
  return <div ref={host} class="cnx-upload" />;
}

const NEXT_THEME: Readonly<Record<ThemeMode, ThemeMode>> = { auto: "light", light: "dark", dark: "auto" };

/** The theme of the page: the system's, or light, or dark (spec 8.8). */
function ThemeToggle(): VNode {
  const [mode, setMode] = useState<ThemeMode>("auto");
  useEffect(() => {
    const media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
    return applyTheme(mode, document.documentElement, media, () => document.dispatchEvent(new Event(THEME_EVENT)));
  }, [mode]);
  return (
    <button type="button" class="cnx-theme-toggle" data-mode={mode} onClick={() => setMode(NEXT_THEME[mode])}>
      Theme: {mode}
    </button>
  );
}

function Placeholder({ label }: { label: string }): VNode {
  return (
    <p class="cnx-placeholder">
      The {label} page is not available in this build yet.
    </p>
  );
}

function Drawer({ children, openNav, onClose }: { children: ComponentChildren; openNav: boolean; onClose: () => void }): VNode {
  // On a narrow screen the sidebar is a drawer; Escape closes it (SHL-207).
  return (
    <aside
      class={`cnx-sidebar${openNav ? " cnx-open" : ""}`}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      {children}
    </aside>
  );
}

export function ShellView({ shell, title, version, components, open, uploadSlot, bridge = null, report = () => undefined }: ShellViewProps): VNode {
  const [nav, setNav] = useState(false);
  const entries = shell.entries.value;
  const pages = shell.pages.value;
  const page = shell.page.value;
  const notice = shell.notice.value;
  const error = shell.error.value;
  const ds = open();
  const info = pages.find((p) => p.id === page);
  let body: VNode | null;
  if (error !== null) {
    body = (
      <p class="cnx-error" role="alert">
        {error}
      </p>
    );
  } else if (page === "load_data" && uploadSlot) {
    body = <UploadHost slot={uploadSlot} />;
  } else if (ds === null || shell.loading.value) {
    body = <p class="cnx-loading">Loading the data set…</p>;
  } else {
    const Page = components[page];
    body = Page !== undefined ? <Page shell={shell} dataset={ds} bridge={bridge} report={report} /> : <Placeholder label={info?.label ?? page} />;
  }
  return (
    <div class="cnx-shell">
      <a class="cnx-skip" href="#cnx-main">
        Skip to main content
      </a>
      <button type="button" class="cnx-nav-toggle" aria-expanded={nav} aria-controls="cnx-sidebar" onClick={() => setNav(!nav)}>
        Menu
      </button>
      {nav && <div class="cnx-scrim" onClick={() => setNav(false)} />}
      <Drawer openNav={nav} onClose={() => setNav(false)}>
        <header class="cnx-brand">
          <strong>{title}</strong>
          {version !== undefined && <small>{version}</small>}
        </header>
        {entries.length >= 2 && (
          <Select
            label="Data set"
            value={shell.datasetKey.value ?? ""}
            options={entries.map((e) => ({ value: e.key, label: e.label }))}
            onChange={(k: string) => shell.selectDataset(k)}
          />
        )}
        <nav id="cnx-sidebar" aria-label="Pages">
          <ul>
            {pages.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  data-page={p.id}
                  aria-current={p.id === page ? "page" : undefined}
                  onClick={() => {
                    shell.goto(p.id);
                    setNav(false);
                  }}
                >
                  {p.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <ThemeToggle />
      </Drawer>
      <main id="cnx-main" tabIndex={-1}>
        {notice !== null && (
          <div class="cnx-notice" role="status">
            <span>{notice}</span>
            <button type="button" aria-label="Dismiss" onClick={() => shell.dismissNotice()}>
              ×
            </button>
          </div>
        )}
        {body}
      </main>
    </div>
  );
}
