import type { Bounds, Camera, Size } from "@cnx/state";
import type { Box } from "./pick";

export interface SpaceMessage {
  t: "space";
  id: string;
  xy: Float32Array;
  z: Float32Array | null;
  /** Data set row of each point; `null` when point `i` is row `i`. */
  rows: Uint32Array | null;
  total: number;
  bounds: Bounds;
  yDown: boolean;
}

/** What the camera and the panel size say, sent with every question. */
export interface ViewMessage {
  camera: Camera;
  size: Size;
}

export type ToPick =
  | SpaceMessage
  | { t: "drop"; id: string }
  | { t: "skip"; id: string; skip: Uint8Array | null }
  | ({ t: "lasso"; rid: number; id: string; polygon: Float32Array } & ViewMessage)
  | ({ t: "box"; rid: number; id: string; box: Box } & ViewMessage)
  | ({ t: "hover"; rid: number; id: string; x: number; y: number; radius: number } & ViewMessage);

export type FromPick =
  | { t: "bitmap"; rid: number; words: Uint32Array; count: number }
  | { t: "hit"; rid: number; row: number }
  | { t: "error"; rid: number; message: string };
