/**
 * The photo editor opened on a picture of a design: what the canvas gives it (the picture, the
 * design's files, a way to put a file in and to point the page's picture at a new one), and the
 * book it keeps of its layers' tiles while it is open — which squares changed since they were
 * last kept, which are still the source picture's — so a rest after each step keeps only what
 * changed, in this browser, and Done sends only that.
 */
import type { Adjustment } from "./photoAdjust.logic";
import {
  cellsOf,
  tileFile,
  type PhotoState,
  type SavedLayer,
  type SavedTile,
  TILE,
} from "./photoFolder.logic";
import { digestOf, keepState, keepTile, tilePng, type KeepKey } from "./photoKeep";
import { maskKey, type PhotoScreen, type Region } from "./photoScreen";

export interface PhotoInDesign {
  /** The design, the photo's folder in it and the state the page's picture shows (null: a plain picture). */
  readonly key: KeepKey;
  /** The page's picture as it was opened (`assets/egret.jpg`, `assets/egret.photo/egret-3.webp`). */
  readonly src: string;
  /** A file of the design as the page loads it; null for one the design does not hold. */
  readonly url: (file: string) => string | null;
  /** The design's files as they stand. */
  readonly files: () => Iterable<string>;
  /** One file of the photo's folder put in; rejects with words a person reads. */
  readonly put: (file: string, bytes: Uint8Array) => Promise<void>;
  /**
   * The page's picture pointed at `flat`, one step on the canvas; false (and nothing pointed)
   * where it is no longer the picture that was opened, unless `anyway`.
   */
  readonly point: (flat: string, anyway: boolean) => boolean;
  /** The editor closed. */
  readonly leave: () => void;
}

/** What the book reads of a layer: the editor's own, as it stands. */
export interface BookLayer {
  readonly key: number;
  readonly name: string;
  readonly visible: boolean;
  readonly opacity: number;
  readonly blend: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly sx?: number | undefined;
  readonly sy?: number | undefined;
  readonly turn?: number | undefined;
  readonly mask?: number | undefined;
  readonly maskOff?: boolean | undefined;
  readonly clip?: boolean | undefined;
  readonly adjust?: Adjustment | undefined;
}

const columns = (w: number) => Math.ceil(w / TILE);

export function makePhotoBook(screen: PhotoScreen, key: KeepKey) {
  // By the screen's key (a layer's, or a mask's `maskKey`): the tile each square is kept as.
  const kept = new Map<number, Map<number, string>>();
  // A layer's source picture and the digest of each of its squares as the source has it.
  const sources = new Map<
    number,
    { readonly file: string; readonly digests: Map<number, string> }
  >();
  const dirty = new Map<number, Set<number>>();
  // Keys whose every square the book has read once.
  const known = new Set<number>();
  const keptOf = (k: number) => {
    let m = kept.get(k);
    if (!m) kept.set(k, (m = new Map()));
    return m;
  };
  const rawDigest = async (k: number, c: ReturnType<typeof cellsOf>[number]) => {
    const px = screen.readRegion(k, c.x, c.y, c.w, c.h);
    return px ? { px, digest: await digestOf(px) } : null;
  };

  /** Brings one square up to what its layer holds now: no tile where it is the source's or empty. */
  const settle = async (k: number, w: number, h: number, cell: number, mask: boolean) => {
    const c = cellsOf(w, h).find((one) => one.row * columns(w) + one.col === cell);
    const read = c ? await rawDigest(k, c) : null;
    if (!c || !read) return;
    const own = keptOf(k);
    const source = sources.get(k);
    if (source && source.digests.get(cell) === read.digest) {
      own.delete(cell);
      return;
    }
    const grey = mask ? Uint8Array.from({ length: c.w * c.h }, (_, i) => read.px[i * 4]!) : null;
    // A mask's square that shows all, a layer's square of nothing: no tile.
    if (
      !source &&
      (grey ? grey.every((v) => v === 255) : read.px.every((v, i) => i % 4 !== 3 || v === 0))
    ) {
      own.delete(cell);
      return;
    }
    const png = await tilePng(grey ?? read.px, c.w, c.h, grey ? 1 : 4);
    const file = tileFile(key.folder, await digestOf(png));
    if (own.get(cell) !== file) await keepTile(key, file, png);
    own.set(cell, file);
  };

  return {
    /** A square as it was opened: its tile, read from the folder or from this browser. */
    opened(k: number, w: number, col: number, row: number, file: string) {
      keptOf(k).set(row * columns(w) + col, file);
    },
    /** The layer's pixels start from `file`, as `screen` holds them now: its squares' digests. */
    async sourced(k: number, file: string, w: number, h: number) {
      const digests = new Map<number, string>();
      for (const c of cellsOf(w, h)) {
        const read = await rawDigest(k, c);
        if (read) digests.set(c.row * columns(w) + c.col, read.digest);
      }
      sources.set(k, { file, digests });
    },
    /** Everything a key holds is known as opened: only what changes from here is read again. */
    known(k: number) {
      known.add(k);
    },
    /** Squares a step changed (its regions). */
    touched(regions: ReadonlyArray<Region>, widthOf: (k: number) => number | null) {
      for (const r of regions) {
        const w = widthOf(r.key);
        if (w === null) continue;
        let d = dirty.get(r.key);
        if (!d) dirty.set(r.key, (d = new Set()));
        for (let row = Math.floor(r.y / TILE); row * TILE < r.y + r.h; row++)
          for (let col = Math.floor(r.x / TILE); col * TILE < r.x + r.w; col++)
            d.add(row * columns(w) + col);
      }
    },
    /**
     * Keeps what changed since the last rest (its tiles in this browser) and answers the photo's
     * state as it stands; the state too is kept, so a tab that dies opens here again.
     */
    async rest(w: number, h: number, layers: ReadonlyArray<BookLayer>): Promise<PhotoState> {
      const saved: Array<SavedLayer> = [];
      for (const l of layers) {
        const keys = l.adjust
          ? []
          : [
              { k: l.key, mask: false },
              ...(l.mask === undefined ? [] : [{ k: maskKey(l.mask), mask: true }]),
            ];
        for (const { k, mask } of keys) {
          const cells = known.has(k)
            ? [...(dirty.get(k) ?? [])]
            : cellsOf(l.w, l.h).map((c) => c.row * columns(l.w) + c.col);
          dirty.delete(k);
          for (const cell of cells) await settle(k, l.w, l.h, cell, mask);
          known.add(k);
        }
        const tiles = (k: number): ReadonlyArray<SavedTile> =>
          [...(kept.get(k) ?? [])]
            .map(([cell, file]) => ({
              col: cell % columns(l.w),
              row: Math.floor(cell / columns(l.w)),
              file,
            }))
            .toSorted((a, b) => a.row - b.row || a.col - b.col);
        const source = sources.get(l.key);
        saved.push({
          name: l.name,
          visible: l.visible,
          opacity: l.opacity,
          blend: l.blend,
          x: l.x,
          y: l.y,
          w: l.w,
          h: l.h,
          sx: l.sx ?? 1,
          sy: l.sy ?? 1,
          turn: l.turn ?? 0,
          clip: l.clip === true,
          maskOff: l.maskOff === true,
          ...(l.adjust ? { adjust: l.adjust } : {}),
          ...(source ? { source: source.file } : {}),
          tiles: l.adjust ? [] : tiles(l.key),
          ...(l.mask === undefined || l.adjust ? {} : { mask: tiles(maskKey(l.mask)) }),
        });
      }
      const state: PhotoState = { w, h, layers: saved };
      await keepState(key, state);
      return state;
    },
  };
}

export type PhotoBook = ReturnType<typeof makePhotoBook>;
