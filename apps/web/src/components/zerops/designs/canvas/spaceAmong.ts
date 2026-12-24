import type { Box, NodeId, ScreenEdit } from "@t3tools/shared/design/model";

import type { DesignSession } from "../designSession";
import { lieOf } from "./geometry";

/**
 * Several things placed freely side by side in one parent, in the order they lie: the room
 * between each two is one number, pulled on the canvas as a row's gap is (1.17).
 */
export interface SpaceAmong {
  readonly axis: "x" | "y";
  /** The room between them now: the middle one of their gaps. */
  readonly gap: number;
  readonly items: ReadonlyArray<{
    readonly node: NodeId;
    readonly box: Box;
    /** Its `left` or `top` as written, along the way they lie. */
    readonly place: number;
  }>;
}

/** One chosen thing as its look says it: where it stands, how it is placed, what it writes. */
export interface AmongPart {
  readonly node: NodeId;
  readonly box: Box;
  readonly position: string;
  /** Its own `left` and `top` as computed. */
  readonly left: string | undefined;
  readonly top: string | undefined;
  readonly parentBox: Box | null;
}

/** What the chosen are, side by side; null unless all stand free in one parent, apart. */
export async function spaceAmong(
  session: DesignSession,
  screen: string,
  nodes: ReadonlyArray<NodeId>,
): Promise<SpaceAmong | null> {
  const tree = session.tree(screen);
  if (!tree || nodes.length < 2 || nodes.some((node) => node.includes("/"))) return null;
  const parent = tree.nodes.get(nodes[0]!)?.parent;
  if (nodes.some((node) => tree.nodes.get(node)?.parent !== parent)) return null;
  const looks = (await (await session.wake(screen))?.looks(nodes)) ?? [];
  if (looks.length !== nodes.length) return null;
  return amongOf(
    looks.map((look) => ({
      node: look.node,
      box: look.box,
      position: look.position,
      left: look.style.left,
      top: look.style.top,
      parentBox: look.parent?.box ?? null,
    })),
  );
}

/** The same over parts already known to share one parent: the inspector's elements. */
export function amongOf(parts: ReadonlyArray<AmongPart>): SpaceAmong | null {
  if (parts.length < 2) return null;
  if (parts.some((part) => part.position !== "absolute" && part.position !== "fixed")) return null;
  const lie = lieOf(parts.map((part) => part.box));
  const axis = lie.direction === "row" ? "x" : "y";
  const size = axis === "x" ? "width" : "height";
  const items = parts
    .map((part) => {
      const written = Number.parseFloat((axis === "x" ? part.left : part.top) ?? "");
      return {
        node: part.node,
        box: part.box,
        place: Number.isFinite(written) ? written : part.box[axis] - (part.parentBox?.[axis] ?? 0),
      };
    })
    .toSorted((a, b) => a.box[axis] - b.box[axis]);
  // One over another along the way they lie has no room between to pull.
  const apart = items.every(
    (item, at) =>
      at === 0 || item.box[axis] >= items[at - 1]!.box[axis] + items[at - 1]!.box[size] - 0.5,
  );
  return apart ? { axis, gap: Math.round(lie.gap), items } : null;
}

/** How far each moves along the way they lie for the room between them to be `gap`. */
export function spacedMoves(
  among: SpaceAmong,
  gap: number,
): Readonly<Record<NodeId, readonly [number, number]>> {
  const size = among.axis === "x" ? "width" : "height";
  const first = among.items[0];
  if (!first) return {};
  let at = first.box[among.axis];
  const moves: Record<NodeId, readonly [number, number]> = {};
  for (const item of among.items) {
    const by = at - item.box[among.axis];
    moves[item.node] = among.axis === "x" ? [by, 0] : [0, by];
    at += item.box[size] + gap;
  }
  return moves;
}

/** The writes that space them so: each one's own `left` or `top`, as one change. */
export function spacedEdits(among: SpaceAmong, gap: number): ReadonlyArray<ScreenEdit> {
  const moves = spacedMoves(among, gap);
  const side = among.axis === "x" ? "left" : "top";
  return among.items.flatMap((item) => {
    const by = moves[item.node]?.[among.axis === "x" ? 0 : 1] ?? 0;
    if (by === 0) return [];
    const value = `${String(Math.round((item.place + by) * 100) / 100)}px`;
    return [{ kind: "style" as const, nodes: [item.node], set: { [side]: value } }];
  });
}
