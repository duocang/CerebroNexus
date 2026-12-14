export interface SectionInfo {
  id: string;
  name: string;
  n: number;
  images: { id: string; label: string }[];
}

/** What the last data change worked out, and the drawing reads. */
export interface Drawn {
  /** One byte per cell: not hidden and not filtered. */
  mask: Uint8Array;
  /** The same, and within the share of cells shown. */
  shown: Uint8Array;
  /** Shown, and in some panel that is drawn. */
  inView: Uint8Array;
}
