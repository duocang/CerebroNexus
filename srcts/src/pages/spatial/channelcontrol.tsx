// The channel panel joined to the page's state and to the tiles (VIV-14): the channels as the manifest's preset and the
// user's choices in `imageViews` make them, the statistics and the values under the pointer from `ChannelReader`, and the
// user's changes written back to the view state. The page puts this over the picture's panel (VIV-19) and hands the
// pointer's place to `PointerReadout.moveTo` while the panel is open.
import type { VNode } from "preact";
import { resolveChannels } from "@cnx/derive";
import type { ChannelDtype, ChannelPreset } from "@cnx/derive";
import { resetImageView, setChannels } from "@cnx/state";
import type { ViewState } from "@cnx/state";
import { ChannelPanel } from "./channelpanel";
import type { ChannelReader, Plane, PointerReadout } from "./channelstats";

export interface ChannelControlProps {
  /** The picture, as the manifest lists it (`channels` are the author's preset). */
  image: { channels: readonly ChannelPreset[]; dtype: ChannelDtype };
  /** What the picture is called in `imageViews` (`imageViewKey(section, picture)`). */
  viewKey: string;
  /** The page's view state (a signal's `value`: read to draw, written when the user changes something). */
  state: { value: ViewState };
  reader: Pick<ChannelReader, "of" | "stats">;
  readout: Pick<PointerReadout, "values">;
  /** The plane shown; the statistics are of it. */
  plane: () => Plane;
  onOpen?: (open: boolean) => void;
  open?: boolean;
}

export function ChannelControl({ image, viewKey, state, reader, readout, plane, onOpen, open }: ChannelControlProps): VNode {
  const channels = resolveChannels(image.channels, state.value.imageViews[viewKey]);
  // reading `stats.value` is what makes the panel draw again when a channel's statistics arrive
  void reader.stats.value;
  return (
    <ChannelPanel
      channels={channels}
      dtype={image.dtype}
      statsOf={(c) => reader.of(c, plane())}
      readout={readout.values.value}
      onChange={(indices, patch) => void (state.value = setChannels(state.value, viewKey, indices, patch))}
      onReset={() => void (state.value = resetImageView(state.value, viewKey))}
      {...(onOpen === undefined ? {} : { onOpen })}
      {...(open === undefined ? {} : { open })}
    />
  );
}
