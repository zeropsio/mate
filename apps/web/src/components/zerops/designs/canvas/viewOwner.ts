/**
 * Who moves the view, and when: the one decision. The view belongs to the person; only a view
 * they have not touched, while the design opens, follows what comes in. Once the opening settled
 * it moves by the person's own hand, a press that asks for it or their following somebody, never
 * by what anybody else does: a page growing, moved, added or taken away by another person or an
 * agent leaves it where it stands.
 *
 * Its owner (`ViewOwner`) is a small state machine, kept by the session:
 * - `canvas`: the view the canvas opened at, untouched since. While the opening settles it
 *   follows (`viewMove`); after, only a new room is fitted.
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
  /** Somebody draws on the design: any Mate's hand, this canvas's own or another's. */
  | "drawing"
  /** The turns that drew new pages ended, and nobody draws. */
  | "turnEnd"
  /** The canvas's room changed: the conversation beside it came, went or was dragged. */
  | "room"
  /** Pages the person's fit holds measured their height for the first time. */
  | "measured";

/**
 * What asks the canvas's view to follow now, or null: nothing. A design not opened yet is opened by
 * its first pages; a new room is fitted; once the opening settled, nothing else; before, while
 * anybody draws (every Mate's hands count), the view follows the drawing; only once nobody draws
 * do the turns' new pages take it, so one Mate's end never takes the view away from what another
 * still draws.
 */
export function viewCause(input: {
  readonly opened: boolean;
  /** The opening stood once with nobody drawing: what anybody draws later is theirs, not the view's. */
  readonly settled: boolean;
  readonly newRoom: boolean;
  readonly drawing: boolean;
  /** Turns that drew new pages ended, and their pages are not shown yet. */
  readonly made: boolean;
}): ViewCause | null {
  if (!input.opened) return "firstPages";
  if (input.newRoom) return "room";
  if (input.settled) return null;
  if (input.drawing) return "drawing";
  return input.made ? "turnEnd" : null;
}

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
 * Where the view goes for `cause`, or null: it stays. `aims` are where the cause would take it (the
 * session's geometry), the one it would rather first: the opening's view for the first pages and a
 * new room; for drawing, the view that holds what is in sight and what was drawn, then the one
 * that holds what was drawn alone, then the pages being drawn now, each at most at the present
 * zoom (none: it holds them already); for a turn's end, its new pages in the free part of the
 * canvas, as many as stand at `READ_ZOOM`, the first always; for measured pages, the fit again.
 * While anybody draws the view only widens, to the first of them pages are still recognised at
 * (`RECOGNISED_ZOOM`), never further: past that the new pages are named in the corner bar
 * (`NewScreens`).
 */
export function viewMove(input: {
  readonly owner: ViewOwner;
  readonly cause: ViewCause;
  readonly aims: ReadonlyArray<View>;
  readonly now: View;
}): View | null {
  const { owner, cause, aims, now } = input;
  if (!MOVES[cause].includes(owner)) return null;
  const aim =
    cause === "drawing"
      ? aims.find((one) => one.zoom <= now.zoom + 0.001 && one.zoom >= RECOGNISED_ZOOM)
      : aims[0];
  if (aim === undefined) return null;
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
