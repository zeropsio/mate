/**
 * A note pinned to an element stays on it when the screen is drawn again: the element is named by
 * its tag, its name and which of the elements alike it is in reading order (`NoteAnchor`), and found
 * by the same in the new text. Its words changing, or it going, leaves the note at its own place.
 */
import type { Box, NodeId, NoteAnchor, ScreenTree } from "@t3tools/shared/design/model";

import type { DesignSessionStore } from "../designSession";

const alike = (tree: ScreenTree, tag: string, label: string) =>
  [...tree.nodes.values()].filter(
    (node) => node.id !== tree.body && node.tag === tag && node.label === label,
  );

/** The anchor of a note at `at` (the screen's pixels) on `node`, whose box is `box`. */
export function anchorOf(
  tree: ScreenTree,
  node: NodeId,
  at: { x: number; y: number },
  box: Box,
): NoteAnchor | null {
  const found = tree.nodes.get(node);
  if (!found || node === tree.body) return null;
  const nth = alike(tree, found.tag, found.label).findIndex((one) => one.id === node);
  return {
    tag: found.tag,
    label: found.label,
    nth: Math.max(0, nth),
    dx: Math.round(at.x - box.x),
    dy: Math.round(at.y - box.y),
  };
}

/** The element an anchor names in this text of the screen, or null where none is like it. */
export function anchoredNode(tree: ScreenTree, anchor: NoteAnchor): NodeId | null {
  const found = alike(tree, anchor.tag, anchor.label);
  return (found[anchor.nth] ?? found[0])?.id ?? null;
}

/** The element under a point of a screen, as a note's anchor; null over the screen's own ground. */
export async function noteAnchorAt(
  store: DesignSessionStore,
  screen: string,
  at: { x: number; y: number },
): Promise<NoteAnchor | null> {
  const state = store.getState();
  const hits = (await (await state.wake(screen))?.hit(at)) ?? [];
  const deepest = hits.at(-1);
  const tree = store.getState().tree(screen);
  return deepest === undefined || tree === null
    ? null
    : anchorOf(tree, deepest.node, at, deepest.box);
}
