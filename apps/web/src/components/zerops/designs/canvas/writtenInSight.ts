/**
 * A text opened to be written in stands where the person can see what they type: the view moves
 * for it only where something really covers the line, the sheet at the canvas's foot or the tools
 * riding on it (or the keys on the glass), each by its own rectangle, never a line across the whole
 * width; then it moves by the least that brings the line clear of all that stands across from it.
 */

/** A rectangle on the canvas's stage, in its pixels. */
export interface StageRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** The room kept between the line being written and what would cover it. */
export const WRITTEN_CLEAR = 8;

/**
 * How far the view moves down (negative: up) so `line` stands clear of `covers`; 0 where none of
 * them covers it. Its top never goes over `topClear` (the corner bar and the page's name).
 */
export function writtenGivesWay(
  line: StageRect,
  covers: ReadonlyArray<StageRect>,
  topClear: number,
): number {
  const across = covers.filter(
    (cover) => line.right > cover.left - WRITTEN_CLEAR && line.left < cover.right + WRITTEN_CLEAR,
  );
  const covered = across.some(
    (cover) => line.bottom > cover.top - WRITTEN_CLEAR && line.top < cover.bottom + WRITTEN_CLEAR,
  );
  if (!covered) return 0;
  // Clear of all that stands across from it: the tools ride on the sheet's edge.
  const clearOf = Math.min(...across.map((cover) => cover.top)) - WRITTEN_CLEAR;
  return Math.min(0, Math.max(clearOf - line.bottom, topClear - line.top));
}
