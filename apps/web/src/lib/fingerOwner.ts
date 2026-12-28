/** What a finger's drag does itself: a field's caret, a slider, a drawing that pans. */
const OWN_DRAG = "input, textarea, select, [contenteditable=true], [role=slider]";

/**
 * Whether something between `target` and `root` takes a drag along `axis` for itself, so a sheet or
 * the menu never moves under it: a field, a slider, what declares its own drags
 * (`touch-action: none`), or what scrolls that way: sideways at all, down while it is scrolled.
 */
export function ownsDrag(target: Element, root: Element, axis: "across" | "down"): boolean {
  if (target.closest(OWN_DRAG) !== null) return true;
  for (let at: Element | null = target; at !== null && at !== root; at = at.parentElement) {
    if (axis === "down" && at.scrollTop > 0) return true;
    const style = getComputedStyle(at);
    if (style.touchAction === "none") return true;
    if (
      axis === "across" &&
      at.scrollWidth > at.clientWidth &&
      (style.overflowX === "auto" || style.overflowX === "scroll")
    )
      return true;
  }
  return false;
}
