// What `window.__bldProbe` reads from the page (spec 11, contracts 3.1).
import { installBuilderProbe } from "@cnx/bridge";
import type { BuilderProbe, ProbeDataset, ProbeProblem } from "@cnx/bridge";
import type { BuilderModel } from "./model";
import { outputOf } from "./recipe";
import type { StatusLog } from "./statuslog";

export function installProbe(model: BuilderModel, log: StatusLog, target: object): BuilderProbe {
  return installBuilderProbe(
    {
      recipe: () => {
        const s = model.state.value;
        return s === null ? null : { version: s.version, json: s.json };
      },
      problems: (): ProbeProblem[] =>
        (model.state.value?.issues ?? []).map((i) => ({
          code: i.code,
          level: i.level === "blocking" ? "block" : "warn",
          dataset: i.dataset,
          field: i.field,
          acknowledged: i.acknowledged,
        })),
      datasets: (): ProbeDataset[] =>
        (model.state.value?.datasets ?? []).map((d) => ({ id: d.id, name: d.name, status: d.status, statusHistory: log.of(d.id) })),
      jobs: () => [...model.jobs.value],
      buildState: () => {
        const b = model.state.value?.build;
        return b === undefined ? null : { enabled: b.enabled, blocking: b.blocking, running: b.running };
      },
      output: () => {
        const s = model.state.value;
        return s === null ? null : outputOf(s.recipe);
      },
      selected: () => model.current.value,
      notice: () => model.notice.value,
      connected: () => model.connected.value,
      errors: () => [...model.faults.value],
    },
    target,
  );
}
