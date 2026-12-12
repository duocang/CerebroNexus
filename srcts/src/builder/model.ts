// What the page knows (spec 6.12): the last `bld_state` and `bld_jobs` R sent,
// whether the connection is up, which data set's page is open, and the text of
// the last refusal. All of it is what R said or what the user pointed at. There
// is no queue and no state of work here: whether a button works is
// `state.build.enabled` and nothing else, and a change takes effect when R's
// next state has it.
import { computed, signal } from "@preact/signals";
import type { BldJob, BldState, BuilderBridge } from "@cnx/bridge";
import type { Edit } from "./recipe";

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
  readonly faults = signal<readonly string[]>([]);

  /** The data set whose page is open. */
  readonly current = computed<string | null>(() => {
    const sets = this.state.value?.datasets ?? [];
    const chosen = this.chosen.value;
    if (chosen !== null && sets.some((d) => d.id === chosen)) return chosen;
    return sets[0]?.id ?? null;
  });

  constructor(private readonly bridge: BuilderBridge) {
    this.connected.value = bridge.connected();
    bridge.onState((state) => {
      this.state.value = state;
      const reply = state.reply;
      if (reply === null) return;
      if (reply.ok) this.notice.value = null;
      else {
        this.notice.value = reply.error ?? "The change was not accepted.";
        this.refusals.value += 1;
      }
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

  choose(id: string): void {
    this.chosen.value = id;
  }

  private send(call: () => number): void {
    try {
      call();
    } catch (e) {
      this.notice.value = (e as Error).message;
    }
  }
}
