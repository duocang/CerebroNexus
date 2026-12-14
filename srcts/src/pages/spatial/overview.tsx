// The overview of a picture as the page lays it over the panel (VIV-204, VIV-15): a box in the lower right corner with
// the whole picture in it (drawn by the renderer into the box's place, `overviewpanel.ts`) and a frame for what the
// panel shows. A click or a drag on it puts the panel's centre where the pointer is. The box takes the pointer; the
// rest of the panel does not feel it. Where the frame is and where a click lands come from `derive`
// (`overviewFrame`, `overviewTarget`); this only draws the frame and hands on the camera the click makes.
import type { VNode } from "preact";
import { useRef } from "preact/hooks";
import { overviewFrame, overviewTarget } from "@cnx/derive";
import type { OverviewPlace, PicturePlace } from "@cnx/derive";
import type { Camera2D } from "@cnx/state";
import "./splitview.css";

export interface OverviewProps {
  /** The picture in the main panel: its size, matrix, the camera and the panel's size. */
  place: PicturePlace;
  /** The overview's own size and camera (`overviewOf`). */
  overview: OverviewPlace;
  /** The user clicked or is dragging: the main panel's camera with its centre moved. */
  onCamera: (camera: Camera2D) => void;
}

export function Overview({ place, overview, onCamera }: OverviewProps): VNode {
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const { width, height } = overview.rect;
  const points = overviewFrame(place, overview)
    .map(([x, y]) => `${x},${y}`)
    .join(" ");
  const move = (e: PointerEvent): void => {
    const rect = box.current?.getBoundingClientRect();
    if (rect === undefined || !(rect.width > 0) || !(rect.height > 0)) return;
    const camera = overviewTarget(place, overview, ((e.clientX - rect.left) * width) / rect.width, ((e.clientY - rect.top) * height) / rect.height);
    if (camera !== null) onCamera(camera);
  };
  return (
    <div
      ref={box}
      class="cnx-overview"
      role="img"
      aria-label="Overview of the whole picture; click or drag to move the view"
      style={{ width: `${width}px`, height: `${height}px` }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        dragging.current = true;
        box.current?.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => dragging.current && move(e)}
      onPointerUp={() => void (dragging.current = false)}
      onPointerCancel={() => void (dragging.current = false)}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDblClick={(e) => e.stopPropagation()}
    >
      <svg class="cnx-overview-svg" width={width} height={height} aria-hidden="true">
        <polygon class="cnx-overview-halo" points={points} />
        <polygon class="cnx-overview-frame" points={points} />
      </svg>
    </div>
  );
}
