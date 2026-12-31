/**
 * The canvas's two cards (what the design holds at the left, the properties at the right) hang
 * under the bars whose presses open them, as tall as what they say and never past the canvas's
 * foot. The bars and the tools stay where they are as a card comes and goes, and so does the view.
 */
/** From the canvas's edge, as its bars stand. */
export const CARD_EDGE = 12;
/** Under a bar: its 12 px from the top, its 36, and 8 between them. */
export const CARD_TOP = 56;
/** From this width of the canvas the tools stand in its middle; under it, between the cards. */
export const TOOLS_STAY_FROM = 980;
/** The least the tools and a card stand apart. */
const TOOLS_APART = 8;
/** The least canvas width at which one card stands over it; under it the one in use is a sheet. */
export const CARD_STANDS_FROM = 640;
/** The least canvas width at which both cards stand; between, the one asked for last does. */
export const CARDS_STAND_FROM = 900;

export type CanvasCardSide = "left" | "right";

/**
 * How a side stands over a canvas `width` wide: as a card, as the sheet at the foot, or not at all.
 * `wanted` is what each side is asked for; `front` the side asked for last.
 */
export function canvasCardStanding(
  side: CanvasCardSide,
  width: number,
  wanted: { readonly left: boolean; readonly right: boolean },
  front: CanvasCardSide,
): "card" | "sheet" | null {
  if (!wanted[side]) return null;
  const other = side === "left" ? wanted.right : wanted.left;
  const own = width >= CARDS_STAND_FROM || !other || front === side;
  if (!own) return null;
  return width >= CARD_STANDS_FROM ? "card" : "sheet";
}

/**
 * What stands as the sheet at the foot of a canvas too narrow for a card (`roomForOne` false): the
 * layers' column while it is open and in front or nothing is chosen, else the properties of what
 * is chosen. A history open over the canvas, or a design that cannot open, stands none.
 */
export function canvasSheet(state: {
  readonly roomForOne: boolean;
  readonly open: boolean;
  readonly historyShown: boolean;
  readonly layersOpen: boolean;
  readonly front: CanvasCardSide;
  readonly selected: boolean;
  readonly inspector: boolean;
}): "list" | "inspector" | null {
  if (state.roomForOne || !state.open || state.historyShown) return null;
  if (state.layersOpen && (state.front === "left" || !state.selected)) return "list";
  return state.selected && state.inspector ? "inspector" : null;
}

/** What the cards leave the tools at either side: nothing on a wide canvas, whose middle is theirs. */
export const toolsBetween = (width: number, left: number, right: number) =>
  width >= TOOLS_STAY_FROM ? { left: 0, right: 0 } : { left, right };

/**
 * The most a card grows to: from under its bar to the canvas's foot, or to above the tools where
 * either card would else come over their row.
 */
export function cardMost(state: {
  readonly viewport: { readonly width: number };
  readonly insetLeft: number;
  readonly insetRight: number;
  readonly toolsWidth: number;
}): string {
  const { insetLeft, insetRight, toolsWidth } = state;
  const { width } = state.viewport;
  const between = toolsBetween(width, insetLeft, insetRight);
  const middle = (between.left + width - between.right) / 2;
  const clear = toolsWidth / 2 + TOOLS_APART;
  const meets =
    toolsWidth > 0 &&
    ((insetLeft > 0 && middle - clear < insetLeft) ||
      (insetRight > 0 && middle + clear > width - insetRight));
  return `calc(100% - ${String(CARD_TOP + (meets ? CARD_TOP : CARD_EDGE))}px)`;
}
