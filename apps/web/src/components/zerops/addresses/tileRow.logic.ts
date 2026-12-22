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
