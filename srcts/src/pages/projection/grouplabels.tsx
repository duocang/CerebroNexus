// The labels of the groups on the picture (PJ-07, "Group labels"): the name of each level of the colour column
// at the middle of its cells, in the colour of the text with a halo of the page colour. They do not take the
// pointer, and a panel that is too small for them shows none.
import type { VNode } from "preact";
import type { ProjectionSession } from "./session";

/** A panel narrower than this many pixels shows no labels: they would cover the cells. */
export const LABELS_MIN_WIDTH = 260;

export function GroupLabels({ session, width }: { session: Pick<ProjectionSession, "look" | "labelPlaces" | "manifest">; width: number }): VNode | null {
  if (!session.look.labels.value || width < LABELS_MIN_WIDTH) return null;
  const places = session.labelPlaces();
  if (places.length === 0) return null;
  // the author's size, when the data set has one
  const size = session.manifest.defaults?.display?.label_size;
  return (
    <svg class="cnx-group-labels" aria-hidden="true">
      {places.map((p) => (
        <text key={p.label} x={p.x} y={p.y} text-anchor="middle" dominant-baseline="central" style={size === undefined ? undefined : { fontSize: `${size}px` }}>
          {p.label}
        </text>
      ))}
    </svg>
  );
}
