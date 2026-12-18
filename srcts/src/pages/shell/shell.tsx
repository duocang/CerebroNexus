// The frame around the pages: the sidebar (logo, data set menu, page list,
// Preferences), the notice and the place where the open page is drawn
// (SHL-201 to SHL-207, SHL-301, SHL-303). The pages themselves are given in
// `components`. The frame is the old Viewer's (ui_page.R, custom.css).
import type { ComponentChildren, VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Bridge, PageReport } from "@cnx/bridge";
import type { Dataset } from "@cnx/dataset";
import { setCanvas2dOnly } from "@cnx/render";
import { Icon, IconSprite } from "@cnx/ui";
import { DatasetLoading } from "./loading";
import { Brand, DatasetSwitcher, Menu, Preferences } from "./sidebar";
import type { Shell } from "./state";

export interface PageProps {
  afterFirstFrame?: () => void;
  shell: Shell;
  /** The open data set; a page is shown only while there is one. */
  dataset: Dataset;
  /** The way to R; `null` where there is none (a test). */
  bridge: Bridge | null;
  /** The page tells the probe about itself here (`null` when it goes away). */
  report: (report: PageReport | null) => void;
  /** R's file input, when the app lets visitors upload; Data info shows it at its top. */
  uploadSlot?: HTMLElement | null;
  /** The welcome line the author wrote for Data info. */
  welcome?: string | undefined;
}

export type PageComponent = (props: PageProps) => VNode | null;

export interface ShellViewProps {
  afterFirstFrame?: () => void;
  shell: Shell;
  title: string;
  version?: string;
  /** The logo as SVG text (the server's own file); without it the title is written instead. */
  logo?: string;
  /** Page id to the component that draws it. A page with none shows a short note. */
  components: Readonly<Record<string, PageComponent>>;
  /** The datasets' current open one; the shell does not hold the handle itself. */
  open: () => Dataset | null;
  bridge?: Bridge | null;
  report?: (report: PageReport | null) => void;
  uploadSlot?: HTMLElement | null;
  welcome?: string;
}

/** Puts R's file input into the page and takes it back when the page goes away. */
export function UploadHost({ slot }: { slot: HTMLElement }): VNode {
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

function Placeholder({ label }: { label: string }): VNode {
  return <p class="cnx-placeholder">The {label} page is not available in this build yet.</p>;
}

/** A notice goes by itself after a few seconds, except the one that says the link was wrong. */
const NOTICE_SECONDS = 6;
const STAYS = /^The link names the dataset/;

function Notice({ shell, text }: { shell: Shell; text: string }): VNode {
  useEffect(() => {
    if (STAYS.test(text)) return;
    const timer = setTimeout(() => shell.dismissNotice(), NOTICE_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <div class="cnx-notice" role="status">
      <span>{text}</span>
      <button type="button" aria-label="Dismiss" onClick={() => shell.dismissNotice()}>
        ×
      </button>
    </div>
  );
}

function Sidebar({ children, open, onClose }: { children: ComponentChildren; open: boolean; onClose: () => void }): VNode {
  // On a narrow screen the sidebar slides in over the page; Escape closes it (SHL-207).
  return (
    <aside
      class={`cnx-sidebar${open ? " cnx-open" : ""}`}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <button type="button" class="cnx-nav-close" aria-label="Close navigation" onClick={onClose}>
        ×
      </button>
      {children}
    </aside>
  );
}

export function ShellView({ shell, title, version, logo, components, open, uploadSlot, welcome, afterFirstFrame, bridge = null, report = () => undefined }: ShellViewProps): VNode {
  const [nav, setNav] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [away, setAway] = useState(false);
  const top = useRef(0);
  const entries = shell.entries.value;
  const page = shell.page.value;
  const notice = shell.notice.value;
  const error = shell.error.value;
  const ds = open();
  // GPU acceleration off: the pages that open from now on draw on a 2D canvas, and the open page is drawn again (its canvas cannot change its context)
  const gpu = shell.prefs.gpu.value;
  setCanvas2dOnly(!gpu);
  const info = shell.pages.value.find((p) => p.id === page);
  const loading = error === null && (ds === null || shell.loading.value);
  const name = entries.find((e) => e.key === shell.datasetKey.value)?.label ?? title;
  let body: VNode | null = null;
  if (error !== null) {
    body = (
      <div role="alert">
        <p class="cnx-error">The dataset could not be loaded. Choose another dataset or reload the app.</p>
        <p class="cnx-hint">{error}</p>
      </div>
    );
  } else if (!loading && ds !== null) {
    const Page = components[page];
    body = Page !== undefined ? <Page key={gpu ? "gpu" : "canvas2d"} shell={shell} dataset={ds} bridge={bridge} report={report} uploadSlot={uploadSlot ?? null} welcome={welcome} {...(afterFirstFrame && { afterFirstFrame })} /> : <Placeholder label={info?.label ?? page} />;
  }
  return (
    <div class="cnx-shell" data-collapsed={collapsed ? "true" : undefined} data-nav-away={away ? "true" : undefined}>
      <IconSprite />
      <a class="cnx-skip" href="#cnx-main">
        Skip to main content
      </a>
      <button type="button" class="cnx-nav-toggle" aria-label="Open navigation" aria-expanded={nav} aria-controls="cnx-sidebar" onClick={() => setNav(!nav)}>
        <span />
        <span />
        <span />
      </button>
      {nav && <div class="cnx-scrim" onClick={() => setNav(false)} />}
      <Sidebar open={nav} onClose={() => setNav(false)}>
        <Brand title={title} version={version} logo={logo} />
        <DatasetSwitcher shell={shell} />
        <Menu shell={shell} onGo={() => setNav(false)} />
        <Preferences shell={shell} />
      </Sidebar>
      <button type="button" class="cnx-collapse-tab" aria-label={collapsed ? "Show the sidebar" : "Hide the sidebar"} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
        <Icon name="chevron-left" />
      </button>
      <main
        id="cnx-main"
        tabIndex={-1}
        onScroll={(e) => {
          // the button that opens the menu of a narrow screen slides away while the page is read downwards
          const at = (e.currentTarget as HTMLElement).scrollTop;
          setAway(at > top.current && at > 0);
          top.current = at;
        }}
      >
        {notice !== null && <Notice shell={shell} text={notice} />}
        {body}
      </main>
      {loading && <DatasetLoading name={name} />}
    </div>
  );
}
