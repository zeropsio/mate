/**
 * Whether a field's selection chooses every letter of it: a new text's words as its field opened,
 * or a triple press. Words laid anew under the field (`text-take`) are then chosen whole again, so
 * the next letter takes their place rather than going in behind them. Sent inside the frame's
 * runtime as its own source text: it must reference nothing outside itself.
 */
export function choosesWhole(element: Node, selection: Selection | null): boolean {
  if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return false;
  const range = selection.getRangeAt(0);
  if (!element.contains(range.startContainer) || !element.contains(range.endContainer))
    return false;
  const all = element.ownerDocument!.createRange();
  all.selectNodeContents(element);
  return range.toString() === all.toString();
}
