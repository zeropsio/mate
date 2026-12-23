/**
 * Where the view goes by itself while it follows (the person has not moved it), once what stands
 * changed. A design opened empty has not been opened yet: its first pages are fitted as an opening
 * fits them. Opened, only a turn drawing moves it, and then it only ever goes out, to hold a page
 * that would stand outside it; a new room (the canvas resized) fits it again. Null: it stays.
 */
interface View {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export function followingView(input: {
  /** The design had something to open on when it was shown. */
  readonly opened: boolean;
  /** A turn draws on it now. */
  readonly drawing: boolean;
  readonly newRoom: boolean;
  /** The opening view of what stands now. */
  readonly fit: View;
  /** The view at the present zoom that holds what the turns drew; null: it holds it already. */
  readonly hold: View | null;
  readonly now: View;
}): View | null {
  const { opened, drawing, newRoom, fit, hold, now } = input;
  const next = !opened
    ? fit
    : !drawing && !newRoom
      ? null
      : drawing
        ? hold === null
          ? null
          : fit.zoom <= now.zoom
            ? fit
            : hold
        : fit;
  if (next === null) return null;
  const same =
    Math.abs(next.zoom - now.zoom) < 0.001 &&
    Math.abs(next.x - now.x) < 1 &&
    Math.abs(next.y - now.y) < 1;
  return same ? null : next;
}
