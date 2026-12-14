// The channel panel of a tiled picture (VIV-102, VIV-110, spec 8.3): a button in a corner of the picture that opens a
// list of its channels, with "All", "None" and "Reset", the values under the pointer, and the channels, of which only
// the rows in view are made (a picture of 64 channels is a list of a few rows). Everything comes in as props: the
// channels as shown (`derive`'s `resolveChannels`), their statistics, the values under the pointer; the user's changes
// go out through `onChange` (to `state`'s `setChannels`) and `onReset`.
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import { valueText } from "@cnx/derive";
import type { ChannelDtype, ChannelSetting, ChannelStats, ChannelValue, PlaneSlider } from "@cnx/derive";
import type { ChannelPatch } from "@cnx/state";
import { visibleRange } from "@cnx/ui";
import { ChannelRow } from "./channelrow";
import { PlaneSliders } from "./planesliders";
import "./channels.css";

/** The height of a channel's row and of the list in pixels (the rows are laid out on this height so that the list can leave out the rest). */
export const ROW_HEIGHT = 124;
export const LIST_HEIGHT = 264;
const OVERSCAN = 2;

export interface ChannelPanelProps {
  /** The channels as shown. */
  channels: readonly ChannelSetting[];
  dtype: ChannelDtype;
  /** The statistics of a channel, once its coarsest level has been read. */
  statsOf: (channel: number) => ChannelStats | undefined;
  /** The values of the shown channels under the pointer, or `null` when it is not over the picture. */
  readout: readonly ChannelValue[] | null;
  /** Some channels change the same way (a tick, a colour, a window, a colour scale, the range of the sliders). */
  onChange: (channels: readonly number[], patch: ChannelPatch) => void;
  /** Every channel as its author set it. */
  onReset: () => void;
  /** Called when the panel is opened or closed (the page reads the values under the pointer only while it is open). */
  onOpen?: (open: boolean) => void;
  /** Whether the panel starts open. */
  open?: boolean;
  /** The Z and T sliders of a picture that has planes (none: no sliders), and what the user does to them. */
  sliders?: readonly PlaneSlider[];
  onPlane?: (axis: "z" | "t", at: number) => void;
  /** The Split button: whether the divider is up. The button is there when `onSplit` is; with the divider up each channel has a second tick, for the right of it. */
  split?: boolean;
  onSplit?: (on: boolean) => void;
  /** The Overview button: whether the overview is allowed to show. The button is there when `onOverview` is. */
  overview?: boolean;
  onOverview?: (shown: boolean) => void;
}

/** The line of values under the pointer: `name value  ·  name value`, an ellipsis for a value that is not there. */
export function readoutText(channels: readonly ChannelSetting[], values: readonly ChannelValue[] | null): string {
  if (values === null) return "";
  const name = new Map(channels.map((c) => [c.index, c.name]));
  return values.map((v) => `${name.get(v.channel) ?? v.channel} ${valueText(v.value)}`).join("  ·  ");
}

export function ChannelPanel(props: ChannelPanelProps): VNode {
  const { channels, dtype, statsOf, readout, onChange, onReset, onOpen, sliders, onPlane, onSplit, onOverview } = props;
  const split = props.split === true;
  const [open, setOpen] = useState(props.open ?? false);
  const [top, setTop] = useState(0);
  const toggle = (): void => {
    setOpen(!open);
    onOpen?.(!open);
  };
  const [start, end] = visibleRange(top, LIST_HEIGHT, ROW_HEIGHT, channels.length, OVERSCAN);
  const all = channels.map((c) => c.index);
  return (
    <div class="cnx-channels" data-open={open}>
      <button type="button" class="cnx-channels-toggle" aria-expanded={open} onClick={toggle}>
        Channels
      </button>
      {open && (
        <div class="cnx-channels-panel">
          <div class="cnx-channels-bar">
            <span class="cnx-channels-title">{channels.length} channels</span>
            <button type="button" onClick={() => onChange(all, { visible: true, side: undefined })}>
              All
            </button>
            <button type="button" onClick={() => onChange(all, { visible: false, side: undefined })}>
              None
            </button>
            {onSplit !== undefined && (
              <button type="button" class="cnx-channels-split" title="Split view: a draggable divider shows other channels on its right" aria-pressed={split} onClick={() => onSplit(!split)}>
                Split
              </button>
            )}
            {onOverview !== undefined && (
              <button type="button" class="cnx-channels-overview" title="The whole picture in a corner, with a frame for what is in view" aria-pressed={props.overview !== false} onClick={() => onOverview(props.overview === false)}>
                Overview
              </button>
            )}
            <button type="button" title="Every channel as the author set it" onClick={onReset}>
              Reset
            </button>
          </div>
          {sliders !== undefined && sliders.length > 0 && onPlane !== undefined && <PlaneSliders sliders={sliders} onChange={onPlane} />}
          <div class="cnx-channels-probe" aria-live="off">
            {readoutText(channels, readout)}
          </div>
          <div class="cnx-channels-list" style={{ maxHeight: `${LIST_HEIGHT}px` }} onScroll={(e) => setTop((e.currentTarget as HTMLElement).scrollTop)} role="list" aria-label="Channels">
            <div class="cnx-channels-rows" style={{ height: `${channels.length * ROW_HEIGHT}px` }}>
              {channels.slice(start, end).map((c, k) => (
                <div class="cnx-channels-slot" role="listitem" key={c.index} style={{ top: `${(start + k) * ROW_HEIGHT}px`, height: `${ROW_HEIGHT}px` }}>
                  <ChannelRow channel={c} dtype={dtype} stats={statsOf(c.index)} split={split} onChange={(patch) => onChange([c.index], patch)} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
