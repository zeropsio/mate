/**
 * Where a write landed in a screen: the innermost element holding the first byte that changed. A
 * hand's cursor stands there, so the person sees what is being written as it is written.
 */
import type { NodeId, ScreenTree } from "@t3tools/shared/design/model";

/** The first offset at which two texts differ; null when they are the same. */
function firstChange(before: string, after: string): number | null {
  const shortest = Math.min(before.length, after.length);
  for (let at = 0; at < shortest; at += 1) if (before[at] !== after[at]) return at;
  return before.length === after.length ? null : shortest;
}

export function whereWritten(
  before: string | null,
  after: string,
  tree: ScreenTree,
): NodeId | null {
  const at = before === null ? 0 : firstChange(before, after);
  if (at === null) return null;
  let found: NodeId | null = null;
  let width = Infinity;
  for (const node of tree.nodes.values()) {
    if (node.id === tree.body) continue;
    const [from, to] = node.range;
    if (from <= at && at <= to && to - from < width) {
      found = node.id;
      width = to - from;
    }
  }
  // A write past every element (a new block at the end) lands on the body's last child.
  if (found === null) {
    const last = tree.nodes.get(tree.body)?.children.at(-1);
    found = last ?? null;
  }
  return found;
}
