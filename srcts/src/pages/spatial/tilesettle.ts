// Waits for the tiles of what is on the screen before a picture of it is saved (VIV-13i, VIV-907): a picture taken
// while a fine tile is on its way would hold the coarse level where the screen will soon hold the fine one. The page
// gives the `idle()` of the tile sources it has and the `waiting` of `tileStats()`; this resolves when the sources have
// nothing in flight (every tile they got has been given to the renderer by then) or after `limitMs`, draws once, and
// says whether the views are complete (a tile that failed, or one that was never asked for, leaves them incomplete).

/** How long a picture waits for tiles at most. */
export const SETTLE_LIMIT_MS = 20_000;

export interface SettleInput {
  /** Resolves when no tile request of the page's sources waits or is on its way. */
  idle: () => Promise<void>;
  /** `Renderer.tileStats().waiting`. */
  waiting: () => number;
  /** Draws the panels that changed. */
  flush: () => void;
  limitMs?: number;
}

export interface Settled {
  /** Every tile the views need was given to the renderer. */
  complete: boolean;
  /** Tiles still missing when the picture is taken. */
  waiting: number;
  /** The limit passed before the sources were idle. */
  timedOut: boolean;
}

export async function settleTiles(input: SettleInput): Promise<Settled> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), input.limitMs ?? SETTLE_LIMIT_MS);
  });
  const first = await Promise.race([input.idle().then(() => "idle" as const), limit]);
  clearTimeout(timer);
  input.flush();
  const waiting = input.waiting();
  return { complete: waiting === 0, waiting, timedOut: first === "timeout" };
}
