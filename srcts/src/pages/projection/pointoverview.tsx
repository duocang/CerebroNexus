import type { VNode } from "preact";
import { useMemo } from "preact/hooks";
import { overviewFrame, overviewOf, overviewTarget, pictureInView } from "@cnx/derive";
import type { PicturePlace } from "@cnx/derive";
import { dataToPanel } from "@cnx/state";
import type { Camera2D, Size } from "@cnx/state";
import type { SpaceData } from "./data";

interface Props {
  space: SpaceData | undefined;
  rect: Size;
  camera: Camera2D;
  drawn: Uint8Array | null;
  onMove: (camera: Camera2D) => void;
}

export function PointOverview({ space, rect, camera, drawn, onMove }: Props): VNode | null {
  if (!space || !rect.width || !rect.height) return null;
  const { bounds, xy } = space;
  const [[x, xmax], [y, ymax]] = bounds;
  const place: PicturePlace = { bounds, camera, rect, yDown: false, matrix: [1, 0, 0, 1, x, y], width: xmax - x, height: ymax - y };
  const ov = pictureInView(place) ? null : overviewOf(place);
  if (!ov) return null;
  const { width, height } = ov.rect;
  const move = (e: PointerEvent): void => {
    const box = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    if (!box.width || !box.height) return;
    const target = overviewTarget(place, ov, (e.clientX - box.left) * width / box.width, (e.clientY - box.top) * height / box.height);
    if (target) onMove(target);
  };
  return (
    <svg class="cnx-point-overview" aria-label="Projection overview" width={width} height={height} viewBox={`0 0 ${width} ${height}`}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e); }}>
      <Dots xy={xy} drawn={drawn} bounds={bounds} camera={ov.camera} rect={ov.rect} />
      <polygon points={overviewFrame(place, ov).map((p) => p.join(",")).join(" ")} />
    </svg>
  );
}

function Dots({ xy, drawn, bounds, camera, rect }: Pick<Props, "drawn" | "camera" | "rect"> & Pick<SpaceData, "xy" | "bounds">): VNode {
  // Bound work independently of the size of the data set. Panning only moves the frame.
  const path = useMemo(() => {
    const step = Math.max(1, Math.ceil(xy.length / 8192));
    let d = "";
    for (let i = 0; i < xy.length / 2; i += step) {
      if (drawn && !drawn[i]) continue;
      const [x, y] = dataToPanel(camera, bounds, rect, false, xy[2 * i] as number, xy[2 * i + 1] as number);
      if (Number.isFinite(x + y)) d += `M${Math.round(x)} ${Math.round(y)}h1`;
    }
    return d;
  }, [xy, drawn, bounds, camera.cx, camera.cy, camera.zoom, camera.rotation_degrees, camera.flip_x, camera.flip_y, rect.width, rect.height]);
  return <path d={path} />;
}
