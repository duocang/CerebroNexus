// What `window.__bldProbe` reads from the page (spec 11, contracts 3.1).
import { installBuilderProbe } from "@cnx/bridge";
import type { BuilderProbe, ProbeDataset, ProbePreview, ProbeProblem, RequestLog } from "@cnx/bridge";
import type { BuilderModel } from "./model";
import { outputOf } from "./recipe";
import type { StatusLog } from "./statuslog";

export function installProbe(model: BuilderModel, log: StatusLog, target: object, requests?: RequestLog): BuilderProbe {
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
        (model.state.value?.datasets ?? []).map((d) => ({ id: d.id, name: d.name, status: d.status, values: d.values, columns: d.columns === null ? null : d.columns.map((c) => c.name), reductions: d.reductions === null ? null : d.reductions.map((r) => r.name), pictures: d.pictures, statusHistory: log.of(d.id) })),
      jobs: () => [...model.jobs.value],
      buildState: () => {
        const b = model.state.value?.build;
        return b === undefined
          ? null
          : { enabled: b.enabled, blocking: b.blocking, running: b.running, phase: b.phase, phases: log.phases(), accounts: [...b.accounts] };
      },
      output: () => {
        const s = model.state.value;
        if (s === null) return null;
        const o = outputOf(s.recipe);
        return { name: o.name, kind: o.kind, dir: o.dir, datasets: o.datasets };
      },
      preview: (): ProbePreview | null => {
        const s = model.previewing.value;
        const id = model.current.value;
        const sp = model.previewingSpatial.value;
        if (sp !== null && id !== null) {
          const by = sp.state.value.panels[0]?.colorBy;
          return {
            dataset: id,
            kind: "spatial",
            placements: sp.panelSections().flatMap(key => {
              const def = sp.defOf(key);
              const sec = sp.section(key);
              const camera = sp.state.value.panels[sp.index(key)]?.camera;
              if (!def || !sec || camera?.kind !== "2d") return [];
              return [{
                region: sp.scope.presetRoi(def.view, sp.chosen.value.length === 1),
                size: sp.looks.pixels(def.view, sec),
                opacity: sp.looks.opacity(def.view, sec),
                rotation: camera.rotation_degrees ?? 0,
              }];
            }),
            tiles: sp.tiles.stats(),
            loadedPictures: sp.panelSections().flatMap(id => {
              const section = sp.section(id);
              if (!section) return [];
              const image = sp.images.current(section);
              return image && sp.images.levels(section, image).length ? [image.label] : [];
            }),
            sections: sp.panelSections().map((p) => sp.sections.find((x) => x.id === p)?.name ?? p),
            status: sp.status.value,
            cells: sp.n,
            drawn: sp.shown.value,
            projection: null,
            colorBy: by !== undefined && by.kind === "meta" ? by.column : null,
            legend: sp.legend.value.map((i) => ({ label: i.label, color: i.color, count: i.count })),
            requests: requests?.all().length ?? 0,
            errors: sp.error.value === null ? [] : [sp.error.value],
          };
        }
        if (s === null || id === null) return null;
        const panel = s.state.value.panels[0];
        const by = panel?.colorBy;
        return {
          dataset: id,
          kind: "projection",
          sections: [],
          status: s.status.value,
          cells: s.n,
          drawn: s.shown.value,
          projection: s.projections.find((p) => p.id === panel?.space.id)?.name ?? null,
          colorBy: by !== undefined && by.kind === "meta" ? by.column : null,
          legend: s.legend.value.map((i) => ({ label: i.label, color: i.color, count: i.count })),
          requests: requests?.all().length ?? 0,
          errors: s.error.value === null ? [] : [s.error.value],
        };
      },
      selected: () => model.current.value,
      notice: () => model.notice.value,
      connected: () => model.connected.value,
      errors: () => [...model.faults.value],
    },
    target,
  );
}
