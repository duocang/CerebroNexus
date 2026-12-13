// What the page knows (spec 6.12): the last `bld_state` and `bld_jobs` R sent,
// whether the connection is up, which data set's page is open, and the text of
// the last refusal. All of it is what R said or what the user pointed at. There
// is no queue and no state of work here: whether a button works is
// `state.build.enabled` and nothing else, and a change takes effect when R's
// next state has it.
import { computed, signal } from "@preact/signals";
import type { BldJob, BldState, BuilderBridge } from "@cnx/bridge";
import type { ProjectionSession } from "../pages/projection/session";
import type { SpatialSession } from "../pages/spatial/session";
import type { Edit } from "./recipe";

/** A file on its way to R. */
export interface Sending {
  id: number;
  name: string;
  sent: number;
  size: number;
}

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
  /** What the last copy of the report came to, in words; `null` before the first. */
  readonly copied = signal<string | null>(null);
  /** The projection session of the preview that is open, for the probe; the Viewer's own object. */
  readonly previewing = signal<ProjectionSession | null>(null);
  /** The spatial session of the preview, when the preview is drawn as the sections; the Viewer's own object. */
  readonly previewingSpatial = signal<SpatialSession | null>(null);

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
      const reply = state.reply;
      if (reply === null) return;
      // the text of the report comes back with the answer to the request for it; only that request has text
      if (reply.text !== null) void this.copyText(reply.text).then((ok) => (this.copied.value = ok ? "Report copied." : "The report could not be copied; the browser did not allow it."));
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

  /** Ask R to do something. */
  action(name: string, params: Record<string, unknown> = {}): void {
    this.send(() => this.bridge.action(name, params));
  }

  /** Ask R for the report of the last build; it is copied when it arrives. */
  copyReport(): void {
    this.copied.value = null;
    this.action("report");
  }

  /** Open a data set's page; R is told, so that the one the user looks at is read first. */
  choose(id: string): void {
    if (this.chosen.value === id) return;
    this.chosen.value = id;
    if (this.connected.value) this.action("focus", { dataset: id });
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
