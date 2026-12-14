// What a page lays over the panel of a large picture (VIV-19): the channel panel with the Z and T sliders, the scale bar,
// the divider of a split view and the overview. Everything comes from `SectionTiles` (what the last draw left on the panel)
// and from the page's view state; what the user does is written back as a new state, and the page draws again. The
// container is a positioned box exactly over the panel that lets the pointer through except on the controls, so the
// panel under it keeps panning and selecting.
import type { VNode } from "preact";
import { splitFromPointer, splitLine } from "@cnx/derive";
import { resetImageView, setCamera, setSplitX } from "@cnx/state";
import type { Camera2D, ViewState } from "@cnx/state";
import { ChannelControl } from "./channelcontrol";
import { OutlineControl } from "./outlinecontrol";
import type { OutlineMode } from "./outlines";
import { ScaleBarView } from "./channelhist";
import { Overview } from "./overview";
import { SplitHandle } from "./splithandle";
import type { PanelPicture, SectionTiles } from "./tilepics";
import "./tilepanel.css";

/** What a page gives the controls. */
export interface PictureHost {
  /** The page's view state (a signal). */
  readonly state: { value: ViewState };
  readonly tiles: SectionTiles;
  /** Makes `next` the page's state and draws again. */
  commit(next: ViewState): void;
  /** The number of the panel in the state's `panels` for a panel of the renderer, or -1. */
  panelIndex(id: string): number;
  /** The "Cells" button of a panel whose section has outlines (the page's one switch for them); absent on a page without outlines. */
  outlines?: { has(panel: string): boolean; mode(): OutlineMode; cycle(): void; notice(): string | null };
}

/** The state as the channel panel writes it: a read gives the page's, a write is committed and drawn. */
function writable(host: PictureHost): { value: ViewState } {
  return {
    get value() {
      return host.state.value;
    },
    set value(next: ViewState) {
      host.commit(next);
    },
  };
}

export interface PicturePanelProps {
  host: PictureHost;
  /** The renderer's id of the panel. */
  panel: string;
  /** More controls of the panel (the outlines button), laid in the same box. */
  children?: VNode | VNode[] | null;
}

/** The part of the controls that depends on the picture on the panel. */
function PictureParts({ host, panel, shown }: { host: PictureHost; panel: string; shown: PanelPicture }): VNode {
  const { picture, place, overview, bar } = shown;
  const state = host.state.value;
  const view = state.imageViews[picture.key];
  const split = !picture.info.rgb && view?.split?.on === true ? splitLine(place, view.split.x) : null;
  const moveCamera = (camera: Camera2D): void => {
    const at = host.panelIndex(panel);
    if (at >= 0) host.commit(setCamera(host.state.value, at, camera));
  };
  return (
    <>
      {picture.problem !== null ? (
        <p class="cnx-tile-problem" role="alert">
          {picture.problem}{" "}
          <button type="button" onClick={() => host.commit(resetImageView(host.state.value, picture.key))}>
            Reset this picture's view
          </button>
        </p>
      ) : (
        !picture.info.rgb && (
          <ChannelControl
            image={picture.info}
            viewKey={picture.key}
            state={writable(host)}
            reader={picture.reader}
            readout={picture.readout}
            open={picture.open}
            onOpen={(open) => {
              picture.open = open;
              if (!open) picture.readout.moveTo(null, [], { z: 0, t: 0 });
            }}
          />
        )
      )}
      <ScaleBarView bar={bar} />
      {split !== null && view?.split !== undefined && (
        <SplitHandle
          line={split}
          locked={splitFromPointer(place, split.x) === null}
          onDrag={(px) => {
            const share = splitFromPointer(place, px);
            if (share !== null) host.commit(setSplitX(host.state.value, picture.key, share));
          }}
        />
      )}
      {overview !== null && <Overview place={place} overview={overview} onCamera={moveCamera} />}
    </>
  );
}

/** The controls over one panel: the picture's, when it has one, and whatever the page adds. */
export function PicturePanel({ host, panel, children }: PicturePanelProps): VNode | null {
  void host.tiles.version.value;
  const shown = host.tiles.at(panel);
  const box = shown?.box;
  if (box === undefined) return null;
  return (
    <div class="cnx-tile-ui" data-panel={panel} style={{ left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` }}>
      <PictureParts host={host} panel={panel} shown={shown as PanelPicture} />
      {host.outlines?.has(panel) === true && <OutlineControl mode={host.outlines.mode()} onCycle={() => host.outlines?.cycle()} notice={host.outlines.notice()} />}
      {children}
    </div>
  );
}

/** The controls of every panel that shows a picture. */
export function PicturePanels({ host }: { host: PictureHost }): VNode {
  void host.tiles.version.value;
  return (
    <>
      {host.tiles.panels().map((id) => (
        <PicturePanel key={id} host={host} panel={id} />
      ))}
    </>
  );
}
