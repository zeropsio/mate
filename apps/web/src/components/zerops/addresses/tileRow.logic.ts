/**
 * Which of a running copy's parts a row of tiles shows, and which wait behind its `+N`: the one fold
 * every row of tiles takes, on a change's card and sheet, a place's row and page, a Mate's main
 * preview and a release. The front door is the first part, by position; `+N` counts parts, never
 * addresses (a part's other addresses are behind its own caret).
 */

/** A tile's part as the fold reads it: a change's says whether the change changed it, or is main's. */
export interface FoldedPart {
  readonly changed?: boolean | undefined;
  /** The Mate's main beside a Draft: never among the change's own. */
  readonly main?: boolean | undefined;
}

export interface TileFold<Part> {
  /** In the row: the front door first, then at most `cap` in all. */
  readonly shown: ReadonlyArray<Part>;
  /** Behind `+N`: every other part the row had no room for. */
  readonly also: ReadonlyArray<Part>;
  /** Beside a Draft: main's parts, where there are several, behind main's own door. */
  readonly beside: ReadonlyArray<Part>;
}

/** A row's tiles before its `+N`: three, two at a phone's width. */
export const TILE_CAP = { wide: 3, narrow: 2 } as const;

/**
 * The fold of one row of tiles: the front door first, then the parts the change changed, then the
 * rest of its own, up to `cap` tiles; what is left behind `+N`. One part left over gets its tile instead: a
 * `+1` would hide one part behind a press. Main's beside a Draft are no part of that count: one stands
 * as its tile after them, several behind main's own door. With none of the change's own, main's are the
 * row.
 */
export function foldTiles<Part extends FoldedPart>(
  parts: ReadonlyArray<Part>,
  cap: number,
): TileFold<Part> {
  const own = parts.filter(({ main }) => main !== true);
  const [front, ...rest] = own.length === 0 ? parts : own;
  if (front === undefined) return { shown: [], also: [], beside: [] };
  const lead = [
    front,
    ...rest.filter(({ changed }) => changed !== false),
    ...rest.filter(({ changed }) => changed === false),
  ];
  const beside = own.length === 0 ? [] : parts.filter(({ main }) => main === true);
  const shown = lead.slice(0, Math.max(cap, 1));
  const also = lead.slice(shown.length);
  return {
    shown: [...shown, ...(also.length === 1 ? also : []), ...(beside.length === 1 ? beside : [])],
    also: also.length === 1 ? [] : also,
    beside: beside.length === 1 ? [] : beside,
  };
}

/** A part's addresses its caret's pop lists: five, then how many more its place's page holds. */
export const ADDRESS_CAP = 5;
