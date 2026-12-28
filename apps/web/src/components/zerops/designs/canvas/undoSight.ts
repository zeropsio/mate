/** What an edit or an undo changed is seen: the view that brings it in sight, moved no further than it must. */
import { designFileKind } from "@t3tools/shared/design/format";
import type { Box } from "@t3tools/shared/design/model";

export interface ViewRoom {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface SeenView {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/**
 * The view in which `box` (world) is in sight, at the same zoom, moved no further than it must:
 * null when any of it is in sight already (an edit or an undo never moves a view that shows what
 * it changed). Out of sight, it comes in whole where it fits; where it does not, it fills the room
 * from its nearer side. The zoom never changes.
 */
export function viewToSee(view: SeenView, room: ViewRoom, box: Box): SeenView | null {
  const left = view.x + box.x * view.zoom;
  const top = view.y + box.y * view.zoom;
  const right = left + box.width * view.zoom;
  const bottom = top + box.height * view.zoom;
  if (right > room.left && left < room.right && bottom > room.top && top < room.bottom) return null;
  /** The shortest shift along one side that brings `[low, high]` into `[from, to]`. */
  const by = (low: number, high: number, from: number, to: number) => {
    if (high - low <= to - from) return low < from ? from - low : high > to ? to - high : 0;
    return high <= from ? to - high : low >= to ? from - low : 0;
  };
  return {
    zoom: view.zoom,
    x: view.x + by(left, right, room.left, room.right),
    y: view.y + by(top, bottom, room.top, room.bottom),
  };
}

/**
 * The components' cards an undo or a redo opens, of the files what it chooses again stands in: a
 * choice in a card that is not on the canvas could be changed unseen by the next key.
 */
export function cardsToOpen(
  files: ReadonlyArray<string>,
  openParts: ReadonlyArray<string>,
): ReadonlyArray<string> {
  return files.filter((file) => designFileKind(file) === "part" && !openParts.includes(file));
}
