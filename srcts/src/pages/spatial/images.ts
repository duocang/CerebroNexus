// The pictures behind the sections (SPT-021 to SPT-025): which one each section
// shows, how the user moved it, and which level of its pyramid is drawn. A
// picture is read only once it is chosen and only as fine as the screen needs.
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { pictureIsDark } from "@cnx/render";
import type { ImageLayer, Renderer } from "@cnx/render";
import { chooseLevel, imageMatrix, isRgbImage, NO_ALIGN } from "./data";
import type { ImageAlign, Picture, SectionData, SectionImage } from "./data";
import { isTiledImage } from "./tilesource";
import type { TiledPicture } from "./tilesource";

export type ImagePort = Pick<Renderer, "addImage" | "hasImage" | "removeImage">;

/** What the pictures need of what they are behind: its name and its pictures (a section, or the nuclei of a Trekker data set). */
export type Pictured = Pick<SectionData, "id" | "images"> & { pictures?: Picture[]; pictureKey?: string; base?: string };

/** What a section's picture choice and alignment are kept under: a view of a section may share its section's. */
const slot = (sec: Pictured): string => sec.pictureKey ?? sec.id;
/** What a picture's pixels are kept under: they are the section's, whichever view shows them. */
const pixels = (sec: Pictured): string => sec.base ?? sec.id;

/** A picture's alignment before the user touches it: none, but for the opacity the author gave it. */
const start = (img: Pick<Picture, "opacity">): ImageAlign => (img.opacity === undefined ? NO_ALIGN : { ...NO_ALIGN, opacity: img.opacity });

/** The picture a section shows: an id of its images, or `null` for none. Unset means the first it has. */
export class SectionImages {
  /** The choice of the user, by section id; a section without an entry shows its first picture. */
  readonly choice = signal<Readonly<Record<string, string | null>>>({});
  /** The changes the user made, by `section/picture`. */
  readonly align = signal<Readonly<Record<string, ImageAlign>>>({});
  /** Every level asked for, by key, for tests and the probe. */
  readonly asked: string[] = [];
  /** Browser-only placement over the unadjusted picture of a Builder preview. */
  draft = new Map<string, Map<string, ImageAlign>>();
  private readonly loading = new Set<string>();
  private readonly have = new Map<string, number[]>();
  /** Whether each picture level that is on the GPU is dark, by the key the renderer has it under. */
  private readonly dark = new Map<string, boolean>();
  private disposed = false;

  constructor(
    private readonly dataset: Dataset,
    private readonly renderer: ImagePort,
    /** Called when a level arrives, so the page draws again. */
    private readonly changed: () => void,
  ) {}

  dispose(): void {
    this.disposed = true;
  }

  /** The picture of a section that is on show, of either kind, or `null`. The first the section lists when the choice is unset. */
  picked(sec: Pictured): Picture | null {
    const c = this.choice.value[slot(sec)];
    if (c === null) return null;
    const all = sec.pictures ?? sec.images;
    return all.find((i) => i.id === (c ?? all[0]?.id)) ?? null;
  }

  /** The picture that is on show when it is a small one (PNG, JPEG) this class draws itself, or `null`. */
  current(sec: Pictured): SectionImage | null {
    const p = this.picked(sec);
    return p !== null && isRgbImage(p) ? p : null;
  }

  /** The picture that is on show when it is a large tiled one (the tile pipeline draws it), or `null`. */
  tiled(sec: Pictured): TiledPicture | null {
    const p = this.picked(sec);
    return p !== null && isTiledImage(p) ? p : null;
  }

  alignOf(sec: Pictured, img: Pick<Picture, "id" | "opacity">): ImageAlign {
    return this.align.value[`${slot(sec)}/${img.id}`] ?? this.draft.get(pixels(sec))?.get(img.id) ?? start(img);
  }

  /** The alignment of a picture under the name a section's pictures are kept by (`slot`: the section's id for all its views). */
  alignAt(key: string, img: Pick<Picture, "id" | "opacity">): ImageAlign {
    return this.align.value[`${key}/${img.id}`] ?? this.draft.get(key)?.get(img.id) ?? start(img);
  }

  /** Whether anything has been set for a picture (by the user, or by the page's own orientation of it): then it is not guessed at. */
  touched(key: string, img: Pick<Picture, "id">): boolean {
    return this.align.value[`${key}/${img.id}`] !== undefined || !!this.draft.get(key)?.has(img.id);
  }

  /** Changes the alignment of a picture by the name its section's pictures are kept by; what `setAlign` does for the picture on show. */
  setAlignAt(key: string, img: Pick<Picture, "id" | "opacity">, patch: Partial<ImageAlign>): void {
    const id = `${key}/${img.id}`;
    this.align.value = { ...this.align.value, [id]: { ...this.alignAt(key, img), ...patch } };
    this.changed();
  }

  choose(section: string, image: string | null): void {
    this.choice.value = { ...this.choice.value, [section]: image };
    this.changed();
  }

  setAlign(sec: Pictured, patch: Partial<ImageAlign>): void {
    const img = this.picked(sec);
    if (img === null) return;
    this.setAlignAt(slot(sec), img, patch);
  }

  /** Back to the placement the author gave (SPT-024). */
  reset(sec: Pictured): void {
    const img = this.picked(sec);
    if (img === null) return;
    const rest = { ...this.align.value };
    delete rest[`${slot(sec)}/${img.id}`];
    this.align.value = rest;
    this.changed();
  }

  private key(sec: Pictured, img: SectionImage, level: number): string {
    return `${this.dataset.fingerprint}:${pixels(sec)}:${img.id}:${level}`;
  }

  /**
   * The layer to draw behind a section's points. `across` is how many screen pixels the picture's first level spans;
   * the level that matches is asked for, and until it is here the nearest one that is.
   */
  layer(sec: Pictured, across: number): ImageLayer | undefined {
    const img = this.current(sec);
    if (img === null) return undefined;
    const align = this.alignOf(sec, img);
    if (!align.shown) return undefined;
    const want = chooseLevel(img, across);
    this.ask(sec, img, want);
    const mine = this.have.get(`${pixels(sec)}/${img.id}`) ?? [];
    if (mine.length === 0) return undefined;
    const level = mine.includes(want) ? want : mine.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
    return { id: this.key(sec, img, level), matrix: imageMatrix(img, level, align), opacity: align.opacity };
  }

  /** Whether the picture a view shows is dark, going by the finest level that is here. */
  isDark(sec: Pictured): boolean {
    const img = this.current(sec);
    if (img === null || !this.alignOf(sec, img).shown) return false;
    const level = this.levels(sec, img)[0];
    return level !== undefined && this.dark.get(this.key(sec, img, level)) === true;
  }

  /** The levels of a picture that are on the GPU, finest first. */
  levels(sec: Pictured, img: SectionImage): number[] {
    return [...(this.have.get(`${pixels(sec)}/${img.id}`) ?? [])].sort((a, b) => a - b);
  }

  private ask(sec: Pictured, img: SectionImage, level: number): void {
    const key = this.key(sec, img, level);
    if (this.renderer.hasImage(key) || this.loading.has(key)) return;
    const lv = img.levels[level];
    if (lv === undefined) return;
    this.loading.add(key);
    this.asked.push(key);
    void this.dataset.image(lv.res).then(
      (bitmap) => {
        this.loading.delete(key);
        if (this.disposed || this.dataset.closed) return;
        this.renderer.addImage(key, bitmap, lv.width, lv.height);
        this.dark.set(key, pictureIsDark(bitmap));
        const id = `${pixels(sec)}/${img.id}`;
        this.have.set(id, [...(this.have.get(id) ?? []), level]);
        this.changed();
      },
      () => this.loading.delete(key),
    );
  }
}
