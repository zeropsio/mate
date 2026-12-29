/**
 * Which of a running copy's parts a row of tiles shows, and which wait behind its `+N`: the one fold
 * every row of tiles takes, on a change's card and sheet, a place's row and page, a Mate's main
 * preview and a release. The front door is the first part, by position; `+N` counts parts, never
 * addresses (a part's other addresses are behind its own caret).
 */

/** A tile's part as the fold reads it: a change's says whether the change changed it. */
export interface FoldedPart {
  readonly changed?: boolean | undefined;
  readonly mark?: string | undefined;
}

export interface TileFold<Part> {
  /** In the row: the front door first, then at most `cap` in all. */
  readonly shown: ReadonlyArray<Part>;
  /** Behind `+N`: parts the change changed that the row had no room for, else every other part. */
  readonly also: ReadonlyArray<Part>;
  /** Behind `+N` too, a change's alone: the parts it brings along unchanged, which run beside it. */
  readonly beside: ReadonlyArray<Part>;
}

/** A row's tiles before its `+N`: three, two at a phone's width. */
export const TILE_CAP = { wide: 3, narrow: 2 } as const;

/**
 * The fold of one row of tiles: the front door first, then, on a change's row, the parts the change
 * changed, every part otherwise, up to `cap` tiles; the rest behind `+N`, a change's unchanged parts
 * always among them. One part left over gets its tile instead: a `+1` would hide one part behind a
 * press.
 */
export function foldTiles<Part extends FoldedPart>(
  parts: ReadonlyArray<Part>,
  cap: number,
): TileFold<Part> {
  const [front, ...rest] = parts;
  if (front === undefined) return { shown: [], also: [], beside: [] };
  const lead = [front, ...rest.filter(({ changed }) => changed !== false)];
  // One that did not build never waits behind `+N`: it takes the last seat before it.
  const seats = Math.max(cap, 1);
  const failed = lead.findIndex(({ mark }) => mark === "failed");
  if (seats > 1 && failed >= seats) lead.splice(seats - 1, 0, ...lead.splice(failed, 1));
  const beside = rest.filter(({ changed }) => changed === false);
  const shown = lead.slice(0, seats);
  const also = lead.slice(shown.length);
  if (also.length + beside.length === 1)
    return { shown: [...shown, ...also, ...beside], also: [], beside: [] };
  return { shown, also, beside };
}

/** A part's addresses its caret's pop lists: five, then how many more its place's page holds. */
export const ADDRESS_CAP = 5;

/**
 * How many tiles a one-line row stands with their names whole (a card's, whose height never
 * moves): of its folds at each cap from one up (`foldTiles`), the largest whose tiles, the gaps
 * between them and its `+N` hold in the row's room. A tile not measured yet counts as standing, so
 * it is drawn and measured; where even the front door alone does not stand, it stands alone, cut.
 */
export function tilesThatStand(input: {
  /** The room the tiles and `+N` have in the row, px. */
  readonly room: number;
  readonly gap: number;
  /** The `+N` press's width. */
  readonly more: number;
  /**
   * The fold at each cap from one up: its tiles' whole widths (a name at its own limit counts as
   * whole; undefined: not measured yet), and whether a `+N` stands beside them.
   */
  readonly folds: ReadonlyArray<{
    readonly widths: ReadonlyArray<number | undefined>;
    readonly behind: boolean;
  }>;
}): number {
  for (let cap = input.folds.length; cap > 1; cap -= 1) {
    const fold = input.folds[cap - 1]!;
    if (fold.widths.some((width) => width === undefined)) return cap;
    const tiles = fold.widths.reduce<number>((sum, width) => sum + (width ?? 0), 0);
    const needs =
      tiles +
      input.gap * Math.max(0, fold.widths.length - 1) +
      (fold.behind ? input.gap + input.more : 0);
    if (needs <= input.room + 0.5) return cap;
  }
  return 1;
}
