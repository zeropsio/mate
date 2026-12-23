/**
 * What an undo or a redo changed is seen: the elements it changed, found by comparing a screen's
 * text before and after, and the view that holds them, moved no further than it must.
 */
import type { Box, NodeId } from "@t3tools/shared/design/model";
import { followNodes, readScreen } from "@t3tools/shared/design/tree";

/** What an element is, for telling whether a change touched it: its tag, attributes and words. */
const signatureOf = (node: {
  readonly tag: string;
  readonly attributes: ReadonlyMap<string, string>;
  readonly text: string | null;
}) => `${node.tag}\u0000${[...node.attributes].join("\u0001")}\u0000${node.text ?? ""}`;

/**
 * The outermost elements of `after` that a change from `before` made or changed. Only taken away:
 * the elements that held what went. None: nothing of the page's elements changed (its title).
 */
export function changedElements(before: string, after: string): ReadonlyArray<NodeId> {
  const old = readScreen(before);
  const now = readScreen(after);
  const followed = followNodes(old, now, [...old.nodes.keys()]);
  const kept = new Set(followed.values());
  const changed = new Set<NodeId>();
  for (const id of now.nodes.keys()) {
    if (id === now.body) continue;
    if (!kept.has(id)) changed.add(id);
  }
  for (const [from, to] of followed) {
    const was = old.nodes.get(from);
    const is = now.nodes.get(to);
    if (!was || !is || to === now.body) continue;
    if (signatureOf(was) !== signatureOf(is)) changed.add(to);
  }
  // What only went: the element that held it, as it stands now.
  if (changed.size === 0) {
    for (const [from, node] of old.nodes) {
      if (followed.has(from) || node.parent === null) continue;
      const holder = followed.get(node.parent);
      if (holder !== undefined && holder !== now.body) changed.add(holder);
    }
  }
  const within = (id: NodeId) => {
    for (
      let at = now.nodes.get(id)?.parent ?? null;
      at !== null;
      at = now.nodes.get(at)?.parent ?? null
    ) {
      if (changed.has(at)) return true;
    }
    return false;
  };
  return [...changed].filter((id) => !within(id));
}

export interface ViewRoom {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface SeenView {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/**
 * The view that holds `box` (world), moved no further than it must: null when it is in view
 * already; at the same zoom when it fits there; else zoomed out until it fits, never in.
 */
export function viewToSee(view: SeenView, room: ViewRoom, box: Box): SeenView | null {
  const left = view.x + box.x * view.zoom;
  const top = view.y + box.y * view.zoom;
  const right = left + box.width * view.zoom;
  const bottom = top + box.height * view.zoom;
  if (left >= room.left && right <= room.right && top >= room.top && bottom <= room.bottom) {
    return null;
  }
  const width = room.right - room.left;
  const height = room.bottom - room.top;
  const zoom = Math.min(
    view.zoom,
    width / Math.max(1, box.width),
    height / Math.max(1, box.height),
  );
  if (zoom < view.zoom) {
    return {
      zoom,
      x: room.left + (width - box.width * zoom) / 2 - box.x * zoom,
      y: room.top + (height - box.height * zoom) / 2 - box.y * zoom,
    };
  }
  const by = (low: number, high: number, from: number, to: number) =>
    low < from ? from - low : high > to ? to - high : 0;
  return {
    zoom: view.zoom,
    x: view.x + by(left, right, room.left, room.right),
    y: view.y + by(top, bottom, room.top, room.bottom),
  };
}
