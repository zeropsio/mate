/**
 * Runs `then` once the browser has painted the frame being drawn now. A press lights what it
 * pressed and sets off its motion (on the compositor) in that frame; the page it opens is drawn
 * after it, while that motion runs on. Drawn in the press's own task, the page held the press's
 * first frame back: a Mate's row pressed in the menu painted nothing for 93–161 ms (four Mates,
 * 2026-12-21), and the band set off that late. A hidden page paints no frame: it runs
 * at once.
 */
export function afterPaint(then: () => void): void {
  if (typeof document === "undefined" || document.visibilityState === "hidden") {
    then();
    return;
  }
  // The frame's own callbacks run before its paint; a task queued from them runs after it.
  requestAnimationFrame(() => {
    setTimeout(then, 0);
  });
}
