/**
 * The inline elements a text field holds, followed from the text it was laid from to the text as
 * it stands: only those still inside the field's own element. One somebody took out of the line
 * (dragged elsewhere, deleted) is no element of the field any more: what the person typed in it
 * goes in as plain words, never as a run naming an element outside the line, which no page takes.
 */
import type { NodeId } from "@t3tools/shared/design/model";
import { followNodes, readScreen } from "@t3tools/shared/design/tree";

export function namesInField(
  was: string,
  now: string,
  field: NodeId,
  inline: ReadonlyArray<NodeId>,
): ReadonlyMap<NodeId, NodeId> {
  const tree = readScreen(now);
  const within = (node: NodeId) => {
    for (let at = tree.nodes.get(node)?.parent; at != null; at = tree.nodes.get(at)?.parent)
      if (at === field) return true;
    return false;
  };
  return new Map([...followNodes(readScreen(was), tree, inline)].filter(([, to]) => within(to)));
}
