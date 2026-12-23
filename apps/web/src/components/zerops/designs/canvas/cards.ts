/**
 * The canvas's two cards (what the design holds at the left, the properties at the right) hang
 * under the bars whose presses open them, as tall as what they say and never past the canvas's
 * foot. The bars and the tools stay where they are as a card comes and goes, and so does the view.
 */
/** From the canvas's edge, as its bars stand. */
export const CARD_EDGE = 12;
/** Under a bar: its 12 px from the top, its 36, and 8 between them. */
export const CARD_TOP = 56;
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
