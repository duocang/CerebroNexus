// The channel panel joined to the page's state and to the tiles (VIV-14, VIV-15): the channels as the manifest's preset
// and the user's choices in `imageViews` make them, the Z and T sliders, the Split and Overview buttons, the statistics
// and the values under the pointer from `ChannelReader`, and the user's changes written back to the view state. The page
// puts this over the picture's panel (VIV-19), draws the divider and the overview from the same state (`SplitHandle`,
// `Overview`), and hands the pointer's place to `PointerReadout.moveTo` while the panel is open.
import type { VNode } from "preact";
import { planeSliders, resolveChannels, resolvePlane } from "@cnx/derive";
import type { ChannelDtype, ChannelPreset, PlaneImage } from "@cnx/derive";
import { resetChannels, setChannels, setOverview, setPlane, setSplit } from "@cnx/state";
import type { ViewState } from "@cnx/state";
import { ChannelPanel } from "./channelpanel";
import type { ChannelReader, PointerReadout } from "./channelstats";

/** The picture, as the manifest lists it: the channels are the author's preset. */
export type ControlImage = PlaneImage & { channels: readonly ChannelPreset[]; dtype: ChannelDtype };

export interface ChannelControlProps {
  image: ControlImage;
  /** What the picture is called in `imageViews` (`imageViewKey(section, picture)`). */
  viewKey: string;
  /** The page's view state (a signal's `value`: read to draw, written when the user changes something). */
  state: { value: ViewState };
  reader: Pick<ChannelReader, "of" | "stats">;
  readout: Pick<PointerReadout, "values">;
  onOpen?: (open: boolean) => void;
  open?: boolean;
}

export function ChannelControl({ image, viewKey, state, reader, readout, onOpen, open }: ChannelControlProps): VNode {
  const view = state.value.imageViews[viewKey];
  const channels = resolveChannels(image.channels, view);
  const plane = resolvePlane(image, view);
  // reading `stats.value` is what makes the panel draw again when a channel's statistics arrive
  void reader.stats.value;
  return (
    <ChannelPanel
      channels={channels}
      dtype={image.dtype}
      statsOf={(c) => reader.of(c, plane)}
      readout={readout.values.value}
      onChange={(indices, patch) => void (state.value = setChannels(state.value, viewKey, indices, patch))}
      onReset={() => void (state.value = resetChannels(state.value, viewKey))}
      sliders={planeSliders(image, plane)}
      onPlane={(axis, at) => void (state.value = setPlane(state.value, viewKey, { [axis]: at }))}
      {...(image.rgb ? {} : { split: view?.split?.on === true, onSplit: (on: boolean) => void (state.value = setSplit(state.value, viewKey, on)) })}
      overview={view?.overview !== false}
      onOverview={(shown) => void (state.value = setOverview(state.value, viewKey, shown))}
      {...(onOpen === undefined ? {} : { onOpen })}
      {...(open === undefined ? {} : { open })}
    />
  );
}
