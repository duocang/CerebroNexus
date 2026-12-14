// One channel of a tiled picture in the channel panel (VIV-102 to VIV-110): a tick and a name, the colour, the histogram
// with the window on it, the two sliders of the window and its numbers, "Auto", the colour scale and the range of the
// sliders. The row only shows what it is given and says what the user did through `onChange`; the numbers (the slider
// ends, how a drag keeps the low end under the high end) are `derive`'s.
import type { VNode } from "preact";
import { dragWindow, sliderRange, sliderStep, tickPatch, windowText } from "@cnx/derive";
import type { ChannelDtype, ChannelSetting, ChannelStats } from "@cnx/derive";
import { CHANNEL_COLORMAPS } from "@cnx/state";
import type { ChannelPatch } from "@cnx/state";
import { ChannelHist } from "./channelhist";

export interface ChannelRowProps {
  channel: ChannelSetting;
  dtype: ChannelDtype;
  /** From the coarsest level, once it has been read. */
  stats: ChannelStats | undefined;
  /** The divider is up: the channel has a second tick, for the right of it. */
  split?: boolean;
  onChange: (patch: ChannelPatch) => void;
}

export function ChannelRow({ channel, dtype, stats, split = false, onChange }: ChannelRowProps): VNode {
  const range = sliderRange(dtype, channel, stats);
  const step = sliderStep(dtype, range);
  const win: readonly [number, number] = [channel.min, channel.max];
  const slide = (end: "min" | "max") => (e: Event) => {
    const v = Number((e.currentTarget as HTMLInputElement).value);
    if (Number.isFinite(v)) onChange({ window: dragWindow(win, end, v, step) });
  };
  return (
    <div class="cnx-channel-row" role="group" aria-label={channel.name} data-channel={channel.index}>
      <label class="cnx-channel-head">
        <input type="checkbox" checked={channel.left} aria-label={split ? `Show ${channel.name} on the left of the divider` : `Show ${channel.name}`} onChange={(e) => onChange(tickPatch(channel, "left", (e.currentTarget as HTMLInputElement).checked, split))} />
        <span class="cnx-channel-name" title={channel.name}>
          {channel.name}
        </span>
        {split && (
          <input
            type="checkbox"
            class="cnx-channel-right"
            checked={channel.right}
            title="Show on the right of the divider"
            aria-label={`Show ${channel.name} on the right of the divider`}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onChange(tickPatch(channel, "right", (e.currentTarget as HTMLInputElement).checked, split))}
          />
        )}
      </label>
      <input class="cnx-channel-color" type="color" value={channel.color} disabled={channel.colormap !== null} aria-label={`Colour of ${channel.name}`} onInput={(e) => onChange({ color: (e.currentTarget as HTMLInputElement).value })} />
      <ChannelHist stats={stats} window={win} color={channel.color} />
      <div class="cnx-channel-sliders">
        <input type="range" min={range[0]} max={range[1]} step={step} value={channel.min} aria-label={`${channel.name} contrast minimum`} onInput={slide("min")} />
        <input type="range" min={range[0]} max={range[1]} step={step} value={channel.max} aria-label={`${channel.name} contrast maximum`} onInput={slide("max")} />
      </div>
      <span class="cnx-channel-window">{windowText(win)}</span>
      <button type="button" class="cnx-channel-auto" title={stats === undefined ? "The contrast can be set from the data once its tiles are here" : "Contrast from the data"} disabled={stats === undefined} onClick={() => stats !== undefined && onChange({ window: stats.auto })}>
        Auto
      </button>
      <div class="cnx-channel-extra">
        <select class="cnx-channel-map" title="Colour map" aria-label={`Colour map of ${channel.name}`} value={channel.colormap ?? ""} onChange={(e) => onChange({ colormap: ((e.currentTarget as HTMLSelectElement).value || null) as ChannelSetting["colormap"] })}>
          <option value="">Colour</option>
          {CHANNEL_COLORMAPS.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <button type="button" class="cnx-channel-range" title="Slider range: the data, or every value the pixel type holds" onClick={() => onChange({ range: channel.range === "full" ? "data" : "full" })}>
          {channel.range === "full" ? "Range: full" : "Range: data"}
        </button>
      </div>
    </div>
  );
}
