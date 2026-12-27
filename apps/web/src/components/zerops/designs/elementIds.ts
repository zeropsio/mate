/**
 * An element's lasting id: the one its file names it by (`DesignText.ids`, by its place in
 * document order), which every Mate knows it by and no change of anybody's renames. The canvas
 * names elements by their place (`n12`); these turn one name into the other.
 */
import type { NodeId } from "@t3tools/shared/design/model";
import { elementOrder } from "@t3tools/shared/design/tree";

import type { DesignSession } from "./designSession";

/** An element's lasting id in the screen's text as the canvas holds it now; null where it has none. */
export const idOfElement = (
  state: Pick<DesignSession, "tree" | "files">,
  screen: string,
  node: NodeId,
): string | null => {
  const tree = state.tree(screen);
  const ids = state.files.get(screen)?.ids;
  if (!tree || ids === undefined) return null;
  const order = elementOrder(tree);
  return order.length === ids.length ? (ids[order.indexOf(node.split("/")[0]!)] ?? null) : null;
};

/** The element of that lasting id as the canvas names it now; null where it is gone. */
export const elementOfId = (
  state: Pick<DesignSession, "tree" | "files">,
  screen: string,
  id: string,
): NodeId | null => {
  const tree = state.tree(screen);
  const ids = state.files.get(screen)?.ids;
  if (!tree || ids === undefined) return null;
  const order = elementOrder(tree);
  return order.length === ids.length ? (order[ids.indexOf(id)] ?? null) : null;
};
