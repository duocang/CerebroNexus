// The large tiled pictures on the panels of a page (VIV-19, spec 8.3, 8.4, 10.4): which picture each panel in view shows,
// the `TileLayer` the renderer is given for it, the scheduler that asks for its tiles, the statistics and the values
// under the pointer, and the overview. A picture that no panel in view shows has no scheduler (its requests are taken back
// and its tiles dropped), so a grid of many sections asks only for those on the screen; at most `TILE_IMAGE_LIMIT`
// pictures are drawn at once and the page says so when more are in view. Pages call, for each draw, `begin()`, then
// `layer()` for each panel with a picture, `overview()` after the panel is given to the renderer, and `end()`.
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { cssPerPixel, DeriveError, OVERVIEW_BOX, OVERVIEW_BOX_NARROW, overviewOf, overviewRect, pictureInView, pointerOnPicture, scaleBar } from "@cnx/derive";
import type { OverviewPlace, PicturePlace, ScaleBar } from "@cnx/derive";
import { TILE_IMAGE_LIMIT } from "@cnx/render";
import type { PanelSpec, Rect, Renderer, TileLayer } from "@cnx/render";
import { imageViewKey } from "@cnx/state";
import type { Bounds, Camera2D, ImageView, ViewState } from "@cnx/state";
import { imageMatrix } from "./data";
import type { ImageAlign, SectionData } from "./data";
import type { Pictured, SectionImages } from "./images";
import { ChannelReader, PointerReadout } from "./channelstats";
import { AutoOrient, authorOriented } from "./orient";
import type { OrientInput } from "./orient";
import { layerChoices, overviewPanel } from "./pictureview";
import type { PictureInfo } from "./pictureview";
import { TileGate } from "./tilegate";
import { settleTiles } from "./tilesettle";
import type { Settled } from "./tilesettle";
import { TileSource } from "./tilesource";
import type { TilePanelView, TiledPicture } from "./tilesource";

/** What a page's renderer must give the tiles: the samples in, whether they are held, what is missing, a draw. */
export type TilePort = Pick<Renderer, "putTile" | "hasTile" | "dropTiles" | "tileStats" | "flush">;
type PanelPort = Pick<Renderer, "setPanel" | "removePanel" | "invalidate">;

/** The panel's overview is this much smaller when the panel is narrower than `NARROW_PANEL` CSS pixels. */
const NARROW_PANEL = 240;

/** One panel in view, as the page tells it. */
export interface TilePanelRequest {
  /** The renderer's id of the panel. */
  id: string;
  /** The section the picture is in (the tile address and the view state name it), not the view of it the panel shows. */
  section: string;
  pic: TiledPicture;
  /** What the user did to the picture's placement and opacity; the picture is only asked about when it is `shown`. */
  align: ImageAlign;
  /** The panel's place on the canvas, CSS pixels. */
  box: Rect;
  camera: Camera2D;
  bounds: Bounds;
  yDown: boolean;
  views: ViewState["imageViews"];
  /** What the automatic orientation needs: set when the panel's cells are known. */
  orient?: OrientInput;
}

/** A picture a page shows, once for all the panels that show it. */
export interface TilePicture {
  readonly id: string;
  /** What `imageViews` calls the picture. */
  readonly key: string;
  readonly section: string;
  readonly pic: TiledPicture;
  readonly info: PictureInfo;
  readonly reader: ChannelReader;
  readonly readout: PointerReadout;
  /** Where the picture's alignment is kept and the cells it lies under, from the first panel that showed it. */
  orient: OrientInput | undefined;
  /** The channel panel is open: only then are the values under the pointer read. */
  open: boolean;
  /** Why the picture is not drawn (a plane or a channel the state names and the picture does not have), or `null`. */
  problem: string | null;
  source: TileSource | undefined;
}

/** The picture on one panel as the last draw left it. */
export interface PanelPicture {
  picture: TilePicture;
  place: PicturePlace;
  /** What the renderer was given; `undefined` while the picture cannot be drawn (`picture.problem` says why). */
  layer: TileLayer | undefined;
  /** What the view state says of the picture (`undefined`: nothing, the author's own). */
  view: ImageView | undefined;
  box: Rect;
  overview: OverviewPlace | null;
  /** The scale bar for the panel's camera, or `null` when the picture's pixel size is not known. */
  bar: ScaleBar | null;
}

export interface TileHooks {
  /** The page is gone or the data set closed: what arrives is dropped. */
  live: () => boolean;
  /** CSS pixels to device pixels. */
  dpr?: () => number;
}

export class SectionTiles {
  /** Said under the page's controls: pictures left out, a picture that cannot be drawn, tiles that could not be read. */
  readonly notice = signal<string | null>(null);
  /** Changes with every draw, so that what shows the panels' pictures (controls, divider, overview) is drawn again. */
  readonly version = signal(0);
  /** The one limit of requests in flight of the whole page. */
  readonly gate = new TileGate();
  /** A picture is being exported: the overviews are left out of the canvas. */
  exporting = false;

  private readonly pictures = new Map<string, TilePicture>();
  private readonly byPanel = new Map<string, PanelPicture>();
  private readonly firstOf = new Map<string, PanelPicture>();
  private readonly panelsOf = new Map<string, Map<string, TilePanelView>>();
  private seen = new Set<string>();
  private leftOut = new Set<string>();
  private overviews = new Set<string>();
  private overviewsNow = new Set<string>();
  private disposed = false;
  private readonly orienting: AutoOrient;

  constructor(
    private readonly dataset: Dataset,
    private readonly renderer: TilePort & PanelPort,
    private readonly images: Pick<SectionImages, "tiled" | "alignOf" | "alignAt" | "setAlignAt" | "touched">,
    private readonly hooks: TileHooks,
  ) {
    this.orienting = new AutoOrient(images, () => {
      if (!this.disposed) this.version.value++;
    });
  }

  /** The pictures that have a scheduler, for tests and the probe. */
  active(): TilePicture[] {
    return [...this.pictures.values()].filter((p) => p.source !== undefined);
  }

  /** The renderer's ids of the panels that show a picture, as the last draw left them. */
  panels(): string[] {
    return [...this.byPanel.keys()];
  }

  /** The picture of a panel as the last draw left it. */
  at(panel: string): PanelPicture | undefined {
    return this.byPanel.get(panel);
  }

  /** The requests of every picture, for the probe. */
  stats(): { pictures: number; requests: number; cancelled: number; delivered: number; errors: number } {
    const out = { pictures: 0, requests: 0, cancelled: 0, delivered: 0, errors: 0 };
    for (const p of this.pictures.values()) {
      if (p.source === undefined) continue;
      const s = p.source.stats;
      out.pictures++;
      out.requests += s.requests;
      out.cancelled += s.cancelled;
      out.delivered += s.delivered;
      out.errors += s.errors;
    }
    return out;
  }

  // ---- one draw ------------------------------------------------------------------------------------------------------

  begin(): void {
    this.seen = new Set();
    this.leftOut = new Set();
    this.byPanel.clear();
    this.firstOf.clear();
    this.overviewsNow = new Set();
    for (const m of this.panelsOf.values()) m.clear();
  }

  /** The layer of the tiled picture a section's panel shows, or `undefined` when it shows none or the user hid it; see `layer`. */
  forPanel(id: string, sec: Pictured & Pick<SectionData, "bounds" | "yDown"> & Partial<Pick<SectionData, "xy" | "presets">>, box: Rect, camera: Camera2D, views: ViewState["imageViews"]): TileLayer | undefined {
    const pic = this.images.tiled(sec);
    if (pic === null) return undefined;
    const align = this.images.alignOf(sec, pic);
    const orient = sec.xy === undefined ? undefined : { slot: sec.pictureKey ?? sec.id, cells: sec.xy, authored: authorOriented(sec.presets) };
    return align.shown ? this.layer({ id, section: sec.base ?? sec.id, pic, align, box, camera, bounds: sec.bounds, yDown: sec.yDown ?? true, views, ...(orient === undefined ? {} : { orient }) }) : undefined;
  }

  /**
   * The layer of a panel's picture, or `undefined` when it cannot be drawn: more pictures are in view than may be
   * drawn at once, or the view state names a plane or channel the picture does not have (told in `notice`).
   */
  layer(r: TilePanelRequest): TileLayer | undefined {
    const picture = this.pictureOf(r);
    if (!this.seen.has(picture.id)) {
      if (this.seen.size >= TILE_IMAGE_LIMIT) {
        this.leftOut.add(picture.id);
        return undefined;
      }
      this.seen.add(picture.id);
    }
    const view = r.views[picture.key];
    picture.orient ??= r.orient;
    const { pic } = r;
    const matrix = imageMatrix(pic, 0, r.align);
    const place: PicturePlace = { matrix, width: pic.width, height: pic.height, camera: r.camera, bounds: r.bounds, rect: { width: r.box.width, height: r.box.height }, yDown: r.yDown };
    const px = pic.physical_size === null ? null : { x: pic.physical_size.x, unit: pic.physical_size.unit };
    let layer: TileLayer | undefined;
    try {
      const choices = layerChoices(picture.info, view);
      layer = {
        id: picture.id,
        matrix,
        opacity: r.align.opacity,
        width: pic.width,
        height: pic.height,
        dtype: pic.dtype,
        rgb: pic.rgb,
        levels: pic.levels.map((l) => ({ width: l.width, height: l.height, tileW: l.tile_w, tileH: l.tile_h })),
        channels: choices.channels,
        plane: choices.plane,
        ...(choices.split === undefined ? {} : { split: choices.split }),
      };
      picture.problem = null;
    } catch (e) {
      if (!(e instanceof DeriveError)) throw e;
      picture.problem = e.message;
    }
    const shown: PanelPicture = { picture, place, layer, view, box: r.box, overview: null, bar: scaleBar(px, cssPerPixel(place)) };
    this.byPanel.set(r.id, shown);
    if (!this.firstOf.has(picture.id)) this.firstOf.set(picture.id, shown);
    let panels = this.panelsOf.get(picture.id);
    if (panels === undefined) this.panelsOf.set(picture.id, (panels = new Map()));
    if (layer !== undefined) panels.set(r.id, { rect: { width: r.box.width, height: r.box.height }, camera: r.camera, bounds: r.bounds, yDown: r.yDown, dpr: this.hooks.dpr?.() ?? 1 });
    return layer;
  }

  /**
   * Puts the overview of a panel's picture in the lower right corner of the panel (a second panel of the renderer that
   * draws the same picture whole), or takes it away: the user turned it off, the whole picture is in view, or a picture is
   * being exported. Call it after the panel was given to the renderer.
   */
  overview(id: string, main: PanelSpec, background: string): void {
    const p = this.byPanel.get(id);
    const name = `${id}-overview`;
    const wanted = p !== undefined && !this.exporting && p.view?.overview !== false && !pictureInView(p.place);
    const ov = wanted ? overviewOf(p.place, Math.min(p.box.width, p.box.height) < NARROW_PANEL ? OVERVIEW_BOX_NARROW : OVERVIEW_BOX) : null;
    if (p === undefined || ov === null || main.tiles === undefined) return;
    p.overview = ov;
    this.renderer.setPanel(name, overviewPanel(main, ov, overviewRect(main.rect, ov), background));
    this.overviews.add(name);
    this.overviewsNow.add(name);
  }

  /** The draw is done: the schedulers are told what the panels show, the pictures that left the screen are let go. */
  end(): void {
    for (const name of this.overviews) {
      if (!this.overviewsNow.has(name)) {
        this.renderer.removePanel(name);
        this.overviews.delete(name);
      }
    }
    for (const picture of this.pictures.values()) {
      const panels = this.panelsOf.get(picture.id);
      const mine = this.firstOf.get(picture.id);
      if (!this.seen.has(picture.id) || mine === undefined || mine.layer === undefined || panels === undefined || panels.size === 0) {
        if (picture.source !== undefined) {
          picture.source.dispose();
          picture.source = undefined;
        }
        continue;
      }
      this.update(picture, mine.layer, [...panels.values()]);
    }
    this.say();
    this.version.value++;
  }

  private update(picture: TilePicture, layer: TileLayer, panels: TilePanelView[]): void {
    try {
      picture.source ??= new TileSource({
        dataset: this.dataset,
        store: this.dataset.tileStore,
        section: picture.section,
        image: picture.pic,
        id: picture.id,
        renderer: this.renderer,
        changed: () => this.arrived(picture),
        gate: this.gate,
      });
      picture.source.update({ matrix: layer.matrix, panels, channels: layer.channels, plane: layer.plane });
    } catch (e) {
      picture.problem = e instanceof Error ? e.message : String(e);
    }
  }

  /** Tiles arrived: the channels whose coarsest level is complete get their statistics. */
  private arrived(picture: TilePicture): void {
    if (this.disposed || !this.hooks.live()) return;
    this.say();
    const mine = this.firstOf.get(picture.id);
    if (mine?.layer === undefined) return;
    picture.reader.refresh(
      mine.layer.channels.filter((c) => c.visible).map((c) => c.index),
      mine.layer.plane,
    );
    const { orient, source } = picture;
    if (orient !== undefined && source !== undefined) {
      this.orienting.consider({ ...orient, id: picture.id, pic: picture.pic, layer: mine.layer, has: (k) => this.renderer.hasTile(picture.id, k), decoded: (k) => source.decoded(k), live: () => !this.disposed && this.hooks.live() });
    }
  }

  private pictureOf(r: TilePanelRequest): TilePicture {
    const id = `${this.dataset.fingerprint}:${r.section}:${r.pic.id}`;
    const have = this.pictures.get(id);
    if (have !== undefined) return have;
    const pic = r.pic;
    const info: PictureInfo = { channels: pic.channels, dtype: pic.dtype, size_z: pic.size_z, size_t: pic.size_t, rgb: pic.rgb, physical_size: pic.physical_size, width: pic.width };
    const made: TilePicture = {
      id,
      key: imageViewKey(r.section, pic.id),
      section: r.section,
      pic,
      info,
      open: false,
      problem: null,
      source: undefined,
      orient: undefined,
      reader: new ChannelReader({
        levels: pic.levels.map((l) => ({ width: l.width, height: l.height, tileW: l.tile_w, tileH: l.tile_h })),
        dtype: pic.dtype,
        decoded: (key) => (made.source === undefined ? Promise.reject(new Error(`${id}: the picture is not on a panel`)) : made.source.decoded(key)),
        has: (key) => this.renderer.hasTile(id, key),
        changed: () => {
          if (!this.disposed) this.version.value++;
        },
      }),
      readout: undefined as unknown as PointerReadout,
    };
    (made as { readout: PointerReadout }).readout = new PointerReadout(made.reader);
    this.pictures.set(id, made);
    return made;
  }

  // ---- what is said ----------------------------------------------------------------------------------------------------

  private say(): void {
    const parts: string[] = [];
    if (this.leftOut.size > 0) {
      parts.push(`Only ${TILE_IMAGE_LIMIT} large pictures are drawn at once; ${this.leftOut.size} more in view ${this.leftOut.size === 1 ? "is" : "are"} left out. Show fewer sections, or scroll some out of view.`);
    }
    for (const p of this.pictures.values()) {
      if (!this.seen.has(p.id)) continue;
      const flipped = p.orient === undefined ? null : this.orienting.said(p.id, p.orient.slot, p.pic);
      if (flipped !== null) parts.push(flipped);
      if (p.problem !== null) parts.push(`Background unavailable: ${p.pic.label}: ${p.problem}.`);
      else if (p.source !== undefined && p.source.stats.errors > 0) {
        const why = p.source.errors.values().next().value as string | undefined;
        parts.push(`Some tiles of ${p.pic.label} could not be read${why === undefined ? "" : ` (${why})`}.`);
      }
    }
    const text = parts.length === 0 ? null : parts.join(" ");
    if (text !== this.notice.peek()) this.notice.value = text;
  }

  /** Asks again for the tiles that failed. Returns how many were forgotten. */
  retry(): number {
    let n = 0;
    for (const p of this.pictures.values()) n += p.source?.retry() ?? 0;
    this.say();
    return n;
  }

  // ---- the pointer ---------------------------------------------------------------------------------------------------

  /** The pointer is at `(x, y)` of a panel (CSS pixels from its top left), or off every panel (`null`). */
  pointer(panel: string | null, x: number, y: number): void {
    const p = panel === null ? undefined : this.byPanel.get(panel);
    for (const q of this.pictures.values()) if (q !== p?.picture && q.readout.values.peek() !== null) q.readout.moveTo(null, [], { z: 0, t: 0 });
    if (p?.layer === undefined || !p.picture.open) return;
    p.picture.readout.moveTo(
      pointerOnPicture(p.place, x, y),
      p.layer.channels.filter((c) => c.visible).map((c) => c.index),
      p.layer.plane,
    );
  }

  // ---- saving a picture ----------------------------------------------------------------------------------------------

  /** Leaves the overviews out of the canvas, waits for the tiles the panels need, and draws once: what is on the canvas is what the file shows. */
  async forExport(limitMs?: number): Promise<Settled> {
    this.exporting = true;
    for (const name of this.overviews) this.renderer.removePanel(name);
    this.overviews.clear();
    return settleTiles({
      idle: async () => void (await Promise.all(this.active().map((p) => (p.source as TileSource).idle()))),
      waiting: () => this.renderer.tileStats().waiting,
      flush: () => void this.renderer.flush(),
      ...(limitMs === undefined ? {} : { limitMs }),
    });
  }

  /** What `forExport` changed is put back by the page's next draw. */
  afterExport(): void {
    this.exporting = false;
  }

  dispose(): void {
    this.disposed = true;
    for (const p of this.pictures.values()) {
      p.source?.dispose();
      p.source = undefined;
    }
  }
}
