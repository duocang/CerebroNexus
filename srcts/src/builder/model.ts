// What the page knows (spec 6.12): the last `bld_state` and `bld_jobs` R sent,
// whether the connection is up, which data set's page is open, and the text of
// the last refusal. All of it is what R said or what the user pointed at. There
// is no queue and no state of work here: whether a button works is
// `state.build.enabled` and nothing else, and a change takes effect when R's
// next state has it.
import { computed, signal } from "@preact/signals";
import type { BldJob, BldMeta, BldState, BuilderBridge } from "@cnx/bridge";
import type { ProjectionSession } from "../pages/projection/session";
import type { SpatialSession } from "../pages/spatial/session";
import { parseMetaView } from "./metaview";
import type { MetaView } from "./metaview";
import type { Edit, RecipeDataset } from "./recipe";

/** What the page has of the columns of a staged data set: the file is being read, is read, or could not be. */
export type MetaLoad = { status: "loading" } | { status: "ready"; view: MetaView } | { status: "failed"; error: string };

/** A file on its way to R. */
export interface Sending {
  id: number;
  name: string;
  sent: number;
  size: number;
}

/** What a request for the report is for: to be put on the clipboard, or to be read on the page. */
type ReportUse = "copy" | "view";

/** How often a page that is used tells R so (a demonstration closes a session nobody uses). */
export const ACTIVITY_EVERY_MS = 30_000;

/** The clipboard, with the old way as the fallback where the page is not a secure context. */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.className = "bld-hidden";
    document.body.appendChild(box);
    box.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    box.remove();
    return ok;
  }
}

export class BuilderModel {
  /** `null` until R has sent the first state. */
  readonly state = signal<BldState | null>(null);
  readonly jobs = signal<readonly BldJob[]>([]);
  readonly connected = signal(false);
  /** Why R refused the last change, until the next one it accepts. */
  readonly notice = signal<string | null>(null);
  /** The data set the user opened, if they did; the first one otherwise (`current`). */
  readonly chosen = signal<string | null>(null);
  /** Counts the refusals, so a field that shows what the user typed shows what R holds again. */
  readonly refusals = signal(0);
  /** What R sent that does not fit the protocol (spec 6.12.1), in the order it came. */
  readonly faults = signal<readonly string[]>([]);
  /** The last of them, for the page to show; `null` when there has been none. */
  readonly fault = computed<string | null>(() => this.faults.value.at(-1) ?? null);
  /** Files this browser is sending to R. The transfer is the page's own (R cannot see the file until it has arrived), so this is the one list of work kept here. */
  readonly sending = signal<readonly Sending[]>([]);
  /** What the last copy of the report or of the path came to, in words; `null` before the first. */
  readonly copied = signal<string | null>(null);
  /** The text of the report of the last build, while the page shows it; `null` otherwise. R's text, not the page's. */
  readonly report = signal<string | null>(null);
  /** What each request for the report is for, by the number its answer carries. */
  private readonly reports = new Map<number, ReportUse>();
  private lastActivity = -Infinity;
  /** The file R wrote of each data set's columns, once read, by data set (what the metadata is configured from; R's file, not a choice of the page's). */
  readonly metas = signal<Readonly<Record<string, MetaLoad & { fingerprint: string }>>>({});
  /** The column of each data set whose levels the metadata page shows. */
  readonly column = signal<Readonly<Record<string, string>>>({});
  /** The text the list of columns is narrowed to. */
  readonly columnFilter = signal("");
  /** The projection session of the preview that is open, for the probe; the Viewer's own object. */
  readonly previewing = signal<ProjectionSession | null>(null);
  /** The spatial session of the preview, when the preview is drawn as the sections; the Viewer's own object. */
  readonly previewingSpatial = signal<SpatialSession | null>(null);
  /** A local spatial edit is scoped to the preview it was made against. */
  readonly spatialDraft = signal<{ rid?: number; id: string; fingerprint: string; value: NonNullable<RecipeDataset["spatial"]> } | null>(null);

  /** The data set whose page is open. */
  readonly current = computed<string | null>(() => {
    const sets = this.state.value?.datasets ?? [];
    const chosen = this.chosen.value;
    if (chosen !== null && sets.some((d) => d.id === chosen)) return chosen;
    return sets[0]?.id ?? null;
  });

  constructor(
    private readonly bridge: BuilderBridge,
    /** Puts text on the clipboard; `false` when the browser would not. */
    private readonly copyText: (text: string) => Promise<boolean> = copyToClipboard,
  ) {
    this.connected.value = bridge.connected();
    bridge.onState((state) => {
      this.state.value = state;
      // a report is of the build that made it
      if (state.build.phase !== "done") this.report.value = null;
      const reply = state.reply;
      if (reply === null) return;
      if (this.spatialDraft.value?.rid === reply.rid) this.spatialDraft.value = null;
      // the text of the report comes back with the answer to the request for it; only that request has text
      if (reply.text !== null) this.takeReport(reply.rid, reply.text);
      // an answer can accept a request and still say something (some of the files were not data sets)
      this.notice.value = reply.error ?? (reply.ok ? null : "The change was not accepted.");
      if (!reply.ok) this.refusals.value += 1;
    });
    bridge.onJobs((jobs) => {
      this.jobs.value = jobs;
    });
    bridge.onConnection((up) => {
      this.connected.value = up;
    });
    bridge.onFault((message) => {
      this.faults.value = [...this.faults.value, message];
    });
  }

  /** Ask R to change the recipe. */
  edit(edit: Edit): void {
    this.send(() => this.bridge.edit(edit.path, edit.value));
  }

  /** Keep the local placement visible until its own reply, even for rapid edits. */
  commitSpatial(edit: Edit): void {
    const draft = this.spatialDraft.value;
    if (!draft) return;
    try {
      const rid = this.bridge.edit(edit.path, edit.value);
      this.spatialDraft.value = { ...draft, rid };
    } catch (e) {
      this.spatialDraft.value = null;
      this.refusals.value += 1;
      this.notice.value = (e as Error).message;
    }
  }

  /** Ask R to do something. */
  action(name: string, params: Record<string, unknown> = {}): void {
    this.send(() => this.bridge.action(name, params));
  }

  /** Ask R for the report of the last build; it is copied when it arrives. */
  copyReport(): void {
    this.copied.value = null;
    this.askReport("copy");
  }

  /** Show the report of the last build (or hide it, when it is shown); the text is R's. */
  viewReport(): void {
    if (this.report.value !== null) {
      this.report.value = null;
      return;
    }
    this.askReport("view");
  }

  /** Put the path of the result on the clipboard. */
  async copyPath(path: string): Promise<void> {
    const ok = await this.copyText(path);
    this.copied.value = ok ? "Path copied." : "The path could not be copied; the browser did not allow it.";
  }

  /** Add one of the bundled examples as a data set. */
  addExample(id: string): void {
    this.action("add_example", { id });
  }

  /** The page was used (a click, a key, a scroll): a demonstration is told, at most every 30 seconds, so that it does not close the session. */
  noteActivity(now: number = Date.now()): void {
    if (this.state.value?.demo == null || !this.connected.value) return;
    if (now - this.lastActivity < ACTIVITY_EVERY_MS) return;
    this.lastActivity = now;
    this.action("activity");
  }

  private askReport(use: ReportUse): void {
    try {
      this.reports.set(this.bridge.action("report"), use);
    } catch (e) {
      this.notice.value = (e as Error).message;
    }
  }

  private takeReport(rid: number | null, text: string): void {
    const use = (rid === null ? undefined : this.reports.get(rid)) ?? "copy";
    if (rid !== null) this.reports.delete(rid);
    if (use === "view") {
      this.report.value = text;
      return;
    }
    void this.copyText(text).then((ok) => (this.copied.value = ok ? "Report copied." : "The report could not be copied; the browser did not allow it."));
  }

  /** Open a data set's page; R is told, so that the one the user looks at is read first. */
  choose(id: string): void {
    if (this.chosen.value === id) return;
    this.chosen.value = id;
    if (this.connected.value) this.action("focus", { dataset: id });
  }

  /** Read the file of a data set's columns, once for each staged result; `read` fetches it. */
  loadMeta(id: string, ref: BldMeta, read: (url: string) => Promise<unknown>): void {
    if (this.metas.value[id]?.fingerprint === ref.fingerprint) return;
    const put = (load: MetaLoad): void => {
      // a result that came after the data set had moved on to another one is not kept
      if (this.metas.value[id]?.fingerprint !== ref.fingerprint) return;
      this.metas.value = { ...this.metas.value, [id]: { ...load, fingerprint: ref.fingerprint } };
    };
    this.metas.value = { ...this.metas.value, [id]: { status: "loading", fingerprint: ref.fingerprint } };
    void read(ref.url).then(
      (raw) => {
        try {
          put({ status: "ready", view: parseMetaView(raw) });
        } catch (e) {
          put({ status: "failed", error: (e as Error).message });
        }
      },
      (e: unknown) => put({ status: "failed", error: e instanceof Error ? e.message : String(e) }),
    );
  }

  /** Show the levels of this column of the data set. */
  showColumn(id: string, name: string): void {
    this.column.value = { ...this.column.value, [id]: name };
  }

  /** Add the files or folders at these paths (typed by the user). */
  addPaths(paths: readonly string[]): void {
    if (paths.length > 0) this.action("add_sources", { paths: [...paths] });
  }

  /** Send files of the user's to R; each one that arrives becomes a data set. */
  async upload(files: readonly File[]): Promise<void> {
    const entry = (file: File): Sending => ({ id: ++this.sendings, name: file.name, sent: 0, size: file.size });
    for (const file of files) {
      const mine = entry(file);
      this.sending.value = [...this.sending.value, mine];
      const update = (change: Partial<Sending>): void => {
        this.sending.value = this.sending.value.map((s) => (s.id === mine.id ? { ...s, ...change } : s));
      };
      try {
        await this.bridge.upload(file, (sent) => update({ sent }));
        this.sending.value = this.sending.value.filter((s) => s.id !== mine.id);
      } catch (e) {
        this.sending.value = this.sending.value.filter((s) => s.id !== mine.id);
        this.notice.value = (e as Error).message;
      }
    }
  }

  private sendings = 0;

  private send(call: () => number): void {
    try {
      call();
    } catch (e) {
      this.notice.value = (e as Error).message;
    }
  }
}
