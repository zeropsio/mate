/**
 * Wrapping what is selected in one new element (a group, a frame, a layout, a mask group), when
 * the wrapped things are placed freely. A new element holds nothing in its own flow then, so by
 * itself it would be as wide as its parent and nothing tall, somewhere else on the page: here it
 * stands where the things stood and is as large as what it holds.
 */
import type { Box, NodeId, ScreenEdit } from "@t3tools/shared/design/model";

import type { NodeLook } from "../frame/protocol";
import { unionOf } from "./geometry";

const px = (value: number) => `${String(Math.round(value * 10) / 10)}px`;

const isFree = (look: NodeLook) => look.position === "absolute" || look.position === "fixed";

/**
 * The edits that wrap `nodes` in an element of `style`. Things in the flow are wrapped as they
 * are. Things placed freely get a wrapper at their place: with `inside: "kept"` it is as large as
 * the box around them and they keep their places in it; with `inside: "flow"` they join its flow
 * (a layout) and it is as large as they make it.
 */
export function wrapEdits(
  looks: ReadonlyArray<NodeLook>,
  nodes: ReadonlyArray<NodeId>,
  style: Readonly<Record<string, string>>,
  inside: "kept" | "flow" = "kept",
): ReadonlyArray<ScreenEdit> {
  const around: Box | null = unionOf(looks.map((look) => look.box));
  const first = looks[0];
  if (around === null || !first || looks.length !== nodes.length || !looks.every(isFree)) {
    return [{ kind: "wrap", nodes, style }];
  }
  // Each thing's own left and top, as written or as it stands in its parent.
  const placeOf = (look: NodeLook) => {
    const parent = look.parent?.box ?? { x: 0, y: 0 };
    const left = Number.parseFloat(look.style.left ?? "");
    const top = Number.parseFloat(look.style.top ?? "");
    return {
      left: Number.isFinite(left) ? left : look.box.x - parent.x,
      top: Number.isFinite(top) ? top : look.box.y - parent.y,
    };
  };
  // The wrapper stands against what its first thing stood against.
  const at = placeOf(first);
  const place = {
    position: "absolute",
    left: px(at.left - (first.box.x - around.x)),
    top: px(at.top - (first.box.y - around.y)),
  };
  return [
    ...looks.map((look) => ({
      kind: "style" as const,
      nodes: [look.node],
      set:
        inside === "flow"
          ? { position: null, left: null, top: null, right: null, bottom: null }
          : {
              left: px(look.box.x - around.x),
              top: px(look.box.y - around.y),
              right: null,
              bottom: null,
            },
    })),
    {
      kind: "wrap",
      nodes,
      style: {
        ...style,
        ...place,
        ...(inside === "flow" ? {} : { width: px(around.width), height: px(around.height) }),
      },
    },
  ];
}
