/**
 * Who moves the view, and when: the one decision. The view belongs to the person; only a view
 * they have not touched follows what others draw.
 *
 * Its owner (`ViewOwner`) is a small state machine, kept by the session:
 * - `canvas`: the view the canvas opened at, untouched since. It follows (`viewMove`).
 * - `fit`: the person's own fit of the whole (⇧1, a page chosen, a component's card opened),
 *   untouched since. Only pages measuring their height for the first time fit it again, so the
 *   first press is as right as a second one would be.
 * - `person`: anything else the person did to the view, or on the canvas: a pan, a zoom, a press,
 *   a "take me there" (a page in the conversation, a new-pages mark, a row in Layers, what an undo
 *   shows, a worker's face), following somebody. Nothing moves it by itself, whoever draws.
 *
 * A session opens `canvas` (`person` when it opens at a page asked for); the person's fit makes
 * `fit`; every other move of theirs, or a change to a page the fit had already measured, makes
 * `person`; a component's card closing gives back the owner it was opened from. The person's own
 * presses move the view because they asked; that is never decided here. Under a finger, a tapped
 * thing the sheet or card it opened would cover gives way by as little as it takes: the tap asked.
 */

export type ViewOwner = "canvas" | "fit" | "person";

/** What asks the view to move while nobody's hand is on it. */
export type ViewCause =
  /** A design shown empty gets its first pages. */
  | "firstPages"
  /** A turn draws on the design. */
  | "drawing"
  /** The turn that drew new pages ended. */
  | "turnEnd"
  /** The canvas's room changed: the conversation beside it came, went or was dragged. */
  | "room"
  /** Pages the person's fit holds measured their height for the first time. */
  | "measured";

interface View {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/** The least zoom a page is recognised at: a view following a turn never widens under it. */
export const RECOGNISED_ZOOM = 0.12;
/** The least zoom a finished page's words are read at: a turn's new pages are fitted at it. */
export const READ_ZOOM = 0.25;

/** Who may move the view for each cause; the rest leave it where it stands. */
const MOVES: Record<ViewCause, ReadonlyArray<ViewOwner>> = {
  firstPages: ["canvas"],
  drawing: ["canvas"],
  turnEnd: ["canvas"],
  room: ["canvas"],
  measured: ["fit"],
};

/**
 * Where the view goes for `cause`, or null: it stays. `aim` is where the cause would take it (the
 * session's geometry): the opening's view for the first pages and a new room; for a turn drawing,
 * the view at most at the present zoom that holds what is in sight and what the turn drew (null
 * when it holds it already); for a turn's end, its new pages in the free part of the canvas, as
 * many as stand at `READ_ZOOM`, the first always; for measured pages, the fit again. While a turn
 * draws the view only widens, and never under `RECOGNISED_ZOOM`: past that the new pages are named
 * in the corner bar (`NewScreens`).
 */
export function viewMove(input: {
  readonly owner: ViewOwner;
  readonly cause: ViewCause;
  readonly aim: View | null;
  readonly now: View;
}): View | null {
  const { owner, cause, aim, now } = input;
  if (aim === null || !MOVES[cause].includes(owner)) return null;
  if (cause === "drawing" && (aim.zoom > now.zoom + 0.001 || aim.zoom < RECOGNISED_ZOOM)) {
    return null;
  }
  const same =
    Math.abs(aim.zoom - now.zoom) < 0.001 &&
    Math.abs(aim.x - now.x) < 1 &&
    Math.abs(aim.y - now.y) < 1;
  return same ? null : aim;
}

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** How much of the free room a page must fill, at least, for a view kept on it to be taken. */
export const KEPT_SHARE = 1 / 5;

/**
 * Whether a view kept from before (where the person left the design, where they looked in
 * another canvas) opens: only where a page stands in the free room it opens in, a fifth of that
 * room at least, or the whole page. Else it is "fit": the design opens as a fresh one does, never
 * on empty ground (the page was removed or moved meanwhile, or the room is another).
 * `room` is the free room on the screen, `pages` the pages' boxes on the canvas.
 */
export function keptViewOpens(input: {
  readonly view: View;
  readonly room: Rect;
  readonly pages: ReadonlyArray<Rect>;
}): View | "fit" {
  const { view, room, pages } = input;
  const enough = room.width * room.height * KEPT_SHARE;
  const stands = pages.some((page) => {
    const left = view.x + page.x * view.zoom;
    const top = view.y + page.y * view.zoom;
    const right = left + page.width * view.zoom;
    const bottom = top + page.height * view.zoom;
    const width = Math.min(right, room.x + room.width) - Math.max(left, room.x);
    const height = Math.min(bottom, room.y + room.height) - Math.max(top, room.y);
    if (width <= 0 || height <= 0) return false;
    const whole = width >= right - left - 0.5 && height >= bottom - top - 0.5;
    return whole || width * height >= enough;
  });
  return stands ? view : "fit";
}
