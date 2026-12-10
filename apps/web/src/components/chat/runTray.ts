/**
 * The run's well, in the class names every place that draws it shares: the timeline's slices,
 * a well standing whole, the now line, its words and the band of what runs alongside. A soft
 * well, not a card: one small step above the canvas with no edge drawn (`bg-run-tray`; its border
 * keeps its width and paints nothing). One radius, the composer's (`rounded-sheet`), in every
 * state; 16 px of padding inside the 1 px border put its words on the conversation's text edge
 * (`TEXT_EDGE`), 12 px inside on a phone.
 */

/**
 * The conversation's one text edge, where every row's words stand: the Mate's, a named voice's, a
 * grey line's, a task's heading, the words inside a well or a box. It is the composer's text edge,
 * 13 px inside the column on a phone, 17 from sm up; nothing stands left of it. A surface drawn
 * inside such a row reaches the column's edges again by `TEXT_EDGE_OUT`.
 */
export const TEXT_EDGE = "px-3.25 sm:px-4.25";
export const TEXT_EDGE_OUT = "-mx-3.25 sm:-mx-4.25";

/** A slice of a card drawn a row at a time; the middle slice's radius stays in run-card.css. */
export const RUN_TRAY_SLICE = {
  top: "rounded-t-sheet border-x border-t border-transparent bg-run-tray px-4 pt-2.75 max-sm:px-3",
  middle: "border-x border-transparent bg-run-tray px-4 max-sm:px-3",
  /** The edge row is 16 px tall: its corners reach the composer's radius across and its height up. */
  bottom: "h-3 rounded-b-sheet border-x border-b border-transparent bg-run-tray",
} as const;

/**
 * A card nothing stands in but its line's row (`cardWhole`) is drawn whole by that row: one box
 * over the edge row's 16 px and over the room its panel holds while it closes (`--card-room`),
 * so its corners are its own. A finished run folded to its line paints no box: its line is its
 * Mate's name line, and the tray stands only while the run works or its work is open. Its other slices keep their geometry and paint nothing; its panel,
 * with nothing in it, takes no room.
 */
export const RUN_TRAY_SLICE_WHOLE = {
  top: "relative isolate border-x border-t border-transparent px-4 pt-2.75 before:absolute before:-inset-x-px before:-top-px before:-bottom-[calc(8px+var(--card-room,0px))] before:-z-1 before:rounded-sheet before:border before:border-transparent before:bg-run-tray before:transition-opacity before:duration-200 before:ease-out-strong has-data-[run-fold=folded]:-mb-2 has-data-[run-fold=shown]:mb-4 has-data-[run-fold=watched]:mb-4 has-data-[run-fold=folded]:before:opacity-0 motion-reduce:before:transition-none max-sm:px-3",
  middle: "border-x border-transparent px-4 max-sm:px-3",
  bottom: "h-2 border-x border-b border-transparent",
} as const;

/**
 * A finished run's card with results under its line, folded to that line: every slice keeps its
 * geometry and paints nothing, as a card drawn whole does, so the name line stands the same with
 * a deploy under it as with none. Its bottom edge takes no room: the words follow the results.
 */
export const RUN_TRAY_SLICE_BARE = {
  top: "border-x border-t border-transparent px-4 pt-2.75 max-sm:px-3",
  middle: "border-x border-transparent px-4 max-sm:px-3",
  bottom: "h-0",
} as const;

/**
 * A tray on its own, not sliced: the Mate at work once its turn is over, a helper's run, a run's
 * line with nothing under it (the box, height and inset of a card holding its line alone).
 */
export const RUN_TRAY_WHOLE =
  "rounded-sheet border border-transparent bg-run-tray px-4 py-2.75 max-sm:px-3";

/** The tray reserves the same space beyond every clock. */
export const RUN_TRAY_GLYPH = "size-4 shrink-0";

/**
 * A finished run's line with nothing under it: the tray's top geometry, painting nothing, and no
 * foot, so the words under it stand as close to their name as under a folded run's.
 */
/**
 * The Mate's answer as a card: the working card's ground and corner, so the card a run worked in
 * becomes the card its answer stands in with no change of surface, and white stays where the
 * person acts (the composer, what waits on them). Its inner edge is the tray's.
 */
export const ANSWER_CARD = "rounded-sheet border border-transparent bg-run-tray";
export const ANSWER_CARD_EDGE = "px-4 max-sm:px-3";

/**
 * A finished run's line with its answer under it is the head of the answer's card: its box is
 * painted folded or open, keeps the card's top corners only, and holds no room under it, so it
 * reaches the answer's body through the edge row (`ANSWER_CARD_BODY`). Its work open, a rule under
 * the log parts what it did from what it said. Added to the whole card's top slice.
 */
export const RUN_TRAY_HEAD =
  "before:rounded-b-none has-data-[run-fold=folded]:before:opacity-100 has-data-[run-fold=shown]:mb-0 has-data-[run-fold=shown]:border-b has-data-[run-fold=shown]:border-b-rule has-data-[run-fold=shown]:pb-3 has-data-[run-fold=watched]:mb-0 has-data-[run-fold=watched]:border-b has-data-[run-fold=watched]:border-b-rule has-data-[run-fold=watched]:pb-3";
/** A card with rows under its line and its answer under those: its edge row is a band of it. */
export const RUN_TRAY_JOINT = "h-2 border-x border-transparent bg-run-tray";
/** The answer under its run's line: the card's body, 2 px under the head so no joint shows. */
export const ANSWER_CARD_BODY =
  "-mt-0.5 rounded-b-sheet border border-transparent border-t-0 bg-run-tray";

export const RUN_LINE_BARE = "border-x border-t border-transparent px-4 pt-2.75 max-sm:px-3";

/**
 * The run's line, the well's foot or head: the Mate's face in a 20 px slot on the text edge (the
 * mark column every line of the card shares, `MARK_COLUMN`), then what it is doing and the run's
 * one clock on the right text edge, as the clocks of the steps under it; once it is over, the same face at
 * rest and grey words ("Worked 16m · 15 commands"), with no name. A hairline 16 px under the
 * log sets it off and its words stand 20 px from it; heading the well — first, or after the work
 * folding shut — it has no hairline and stands 4 px down.
 */
export const RUN_NOW_LINE =
  "grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-2 mt-4 border-t border-rule pt-5 pb-1 [&:nth-child(1_of_:not([hidden]))]:mt-0 [&:nth-child(1_of_:not([hidden]))]:border-t-0 [&:nth-child(1_of_:not([hidden]))]:pt-1 [[data-folding]+&]:mt-0 [[data-folding]+&]:border-t-0 [[data-folding]+&]:pt-1";

/**
 * The line's words, in its flexible column, so the clock never moves for them: at the size of the
 * words a Mate says under it, apart from them by ink alone.
 */
export const RUN_NOW_WORDS = "relative min-w-0 text-prose";

/** One line: the step, and after it what it runs and for how long. */
export const RUN_NOW_HEAD = "block min-w-0 truncate";

export const RUN_NOW_VERB = "font-medium text-foreground";

/** The composing dots beside the line's words, at 70 %. */
export const NOW_DOTS = "ms-1.5 inline-flex scale-70 align-middle";

/**
 * What runs alongside while the run goes on, and the result once it is over, under the now line:
 * a hairline 12 px down, its rows 6 px under it; nothing at all when they have no row.
 */
export const RUN_BAND =
  "relative pt-4.75 empty:hidden before:absolute before:inset-x-0 before:top-3 before:h-px before:bg-rule in-data-tray-bare:-mt-1.5 in-data-tray-bare:pt-0 in-data-tray-bare:before:hidden";
