/**
 * Whether a Markdown checkbox ticks its task item: only a task item's own box does. The parser makes
 * that box with no place in the source, while a checkbox written as HTML keeps its tag's place, and
 * ticking it would rewrite the marker of the item it stands in.
 */
export function ticksTask(node: { readonly position?: unknown } | undefined): boolean {
  return node !== undefined && node.position === undefined;
}
