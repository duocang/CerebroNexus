// The workspace of the Builder (spec 6.11). Everything on it is drawn from
// what R last said (`model.state`); a control sends a change or an action and
// the page shows what R answers.
import type { VNode } from "preact";
import type { BuilderModel } from "./model";
import { STATUS_LABEL } from "./statuses";

export interface WorkspaceProps {
  model: BuilderModel;
  title: string;
}

export function Workspace({ model, title }: WorkspaceProps): VNode {
  const state = model.state.value;
  if (state === null) return <p class="bld-connection">Waiting for R</p>;
  const current = model.current.value;
  return (
    <div class="bld-shell">
      <h1>{title}</h1>
      <ul>
        {state.datasets.map((d) => (
          <li key={d.id}>
            <button type="button" aria-current={d.id === current ? "true" : undefined} onClick={() => model.choose(d.id)}>
              {d.name}
            </button>{" "}
            <span data-status={d.status}>{STATUS_LABEL[d.status]}</span>
          </li>
        ))}
      </ul>
      <button type="button" disabled={!state.build.enabled || !model.connected.value} onClick={() => model.action("build")}>
        Build
      </button>
      {model.notice.value !== null && <p role="alert">{model.notice.value}</p>}
    </div>
  );
}
