/**
 * What the selection's bar shows: the same rows the properties column has, cut at its first few.
 * The bar is the column's own controls in the column's own order, so nothing is said twice in two
 * ways; which rows stand on it for each kind of thing is this one table.
 */

/** What is in hand, as the bar tells kinds apart. */
export type BarKind = "screen" | "text" | "stack" | "picture" | "box" | "use" | "several";

/**
 * A row of the column that also stands on the bar, by the id the row itself wears (`bar="type.font"`):
 * never by its label's words, so a renamed label cannot take it off the bar.
 */
export interface BarRow {
  readonly id: string;
  /** The room its controls take on the bar, in pixels. */
  readonly width: number;
}

/** What tells one kind from another: read off the selection once, by whoever holds it. */
export interface BarFacts {
  readonly selection: "none" | "screen" | "component" | "elements";
  /** How many elements are selected. */
  readonly count: number;
  /** Every one is a use of a component. */
  readonly use: boolean;
  /** Every one holds words. */
  readonly words: boolean;
  /** It is a picture. */
  readonly picture: boolean;
  /** It lays its own things out in a row, a column or a grid. */
  readonly stacks: boolean;
}

/**
 * The kind of what is selected, or null where the bar has no controls of its own: nothing, or a
 * component's own card (its panel is the column's).
 */
export function barKindOf(facts: BarFacts): BarKind | null {
  if (facts.selection === "none" || facts.selection === "component") return null;
  if (facts.selection === "screen") return "screen";
  if (facts.count === 0) return null;
  if (facts.count > 1) return "several";
  if (facts.use) return "use";
  if (facts.words) return "text";
  if (facts.picture) return "picture";
  return facts.stacks ? "stack" : "box";
}

const ROWS: Readonly<Record<BarKind, ReadonlyArray<BarRow>>> = {
  screen: [
    { id: "screen.device", width: 168 },
    { id: "screen.theme", width: 132 },
  ],
  text: [
    { id: "type.font", width: 132 },
    { id: "type.size", width: 64 },
    { id: "type.align", width: 124 },
    { id: "type.colour", width: 124 },
  ],
  stack: [
    { id: "layout.flow", width: 156 },
    { id: "layout.gap", width: 136 },
    { id: "fill.layer", width: 148 },
  ],
  picture: [
    { id: "fill.layer", width: 148 },
    { id: "fill.fit", width: 148 },
    { id: "corners.radius", width: 72 },
  ],
  box: [
    { id: "fill.layer", width: 148 },
    { id: "corners.radius", width: 72 },
  ],
  // A use's choices are its component's own: every one of them wears this one id.
  use: [{ id: "use.choice", width: 148 }],
  several: [{ id: "position.align", width: 168 }],
};

/** The most rows a kind may hold: five controls stay five. */
export const BAR_MOST = 5;

/** The rows that stand on the bar for a kind, in the column's order. */
export const barRowsOf = (kind: BarKind | null): ReadonlyArray<BarRow> =>
  kind === null ? [] : ROWS[kind];

/** The bar's row for a row of the column, or undefined where that row is the column's alone. */
export const barRowOf = (rows: ReadonlyArray<BarRow>, id: string | undefined): BarRow | undefined =>
  id === undefined ? undefined : rows.find((row) => row.id === id);
