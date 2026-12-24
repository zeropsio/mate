/**
 * Wrapping what is selected in one new element (a group, a frame, a layout, a mask group), when
 * the wrapped things are placed freely. A new element holds nothing in its own flow then, so by
 * itself it would be as wide as its parent and nothing tall, somewhere else on the page: here it
 * stands where the things stood and is as large as what it holds. Taking a wrapper away again
 * leaves what it held where it stands.
 */
import type { Box, NodeId, ScreenEdit } from "@t3tools/shared/design/model";

import type { NodeLook } from "../frame/protocol";
import { unionOf } from "./geometry";

const px = (value: number) => `${String(Math.round(value * 10) / 10)}px`;
const pxUp = (value: number) => `${String(Math.ceil(value * 10 - 0.001) / 10)}px`;

const isFree = (look: NodeLook) => look.position === "absolute" || look.position === "fixed";

const lengthOf = (value: string | undefined) => {
  const number = Number.parseFloat(value ?? "");
  return Number.isFinite(number) ? number : 0;
};

/**
 * Its border box as laid out before a turn or a scale: its own size about the centre of the box
 * it covers on the page (a turn grows that box, it never moves the place).
 */
function laidOut(look: NodeLook): Box {
  const width = lengthOf(look.style.width) || look.box.width;
  const height = lengthOf(look.style.height) || look.box.height;
  return {
    x: look.box.x + look.box.width / 2 - width / 2,
    y: look.box.y + look.box.height / 2 - height / 2,
    width,
    height,
  };
}

/** Where a freely placed thing's containing block starts on the page, from its own left and top. */
export function originOf(look: NodeLook): { x: number; y: number } {
  const box = laidOut(look);
  return {
    x: box.x - lengthOf(look.style["margin-left"]) - lengthOf(look.style.left),
    y: box.y - lengthOf(look.style["margin-top"]) - lengthOf(look.style.top),
  };
}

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
  // The wrapper stands against what its first thing stood against; each thing keeps its own
  // left and top, less the wrapper's.
  const origin = originOf(first);
  const left = around.x - origin.x;
  const top = around.y - origin.y;
  return [
    ...looks.map((look) => ({
      kind: "style" as const,
      nodes: [look.node],
      set:
        inside === "flow"
          ? { position: null, left: null, top: null, right: null, bottom: null }
          : {
              left: px(lengthOf(look.style.left) - left),
              top: px(lengthOf(look.style.top) - top),
              right: null,
              bottom: null,
            },
    })),
    {
      kind: "wrap",
      nodes,
      style: {
        ...style,
        position: "absolute",
        left: px(left),
        top: px(top),
        // Never a hair less than what it holds: words a tenth too narrow break.
        ...(inside === "flow" ? {} : { width: pxUp(around.width), height: pxUp(around.height) }),
      },
    },
  ];
}

/**
 * The edits that take `group` away and leave everything it held where it stands on the page, to
 * the pixel. A group placed freely hands its place on: what stood freely in it keeps its own place
 * plus the group's; what lay in its flow (a row's cards) is placed freely where it lay, at its own
 * size. A group in its parent's flow lets the things of its own flow join that flow, as a layout
 * does; freely placed ones stand where they stood. `children` are the group's elements' looks.
 */
export function unwrapEdits(
  group: NodeLook | undefined,
  children: ReadonlyArray<NodeLook>,
  node: NodeId,
): ReadonlyArray<ScreenEdit> {
  const unwrap: ScreenEdit = { kind: "unwrap", node };
  if (!group) return [unwrap];
  // Where what the group stood against starts on the page; where its own padding edge stands.
  const origin = isFree(group) ? originOf(group) : (group.parent?.box ?? { x: 0, y: 0 });
  const inner = laidOut(group);
  const padding = {
    x: inner.x + lengthOf(group.style["border-left-width"]),
    y: inner.y + lengthOf(group.style["border-top-width"]),
  };
  const moved = children.flatMap((child): ReadonlyArray<ScreenEdit> => {
    const free = isFree(child);
    // Under a group that places nothing (static) a free thing already stands against another.
    if (!isFree(group) && (!free || group.position === "static")) return [];
    // A free thing's own left and top (a turn leaves them alone) from the group's padding edge;
    // a thing of the group's flow from where it lies.
    const box = laidOut(child);
    const x = free
      ? padding.x + lengthOf(child.style.left)
      : box.x - lengthOf(child.style["margin-left"]);
    const y = free
      ? padding.y + lengthOf(child.style.top)
      : box.y - lengthOf(child.style["margin-top"]);
    return [
      {
        kind: "style",
        nodes: [child.node],
        set: {
          ...(free ? {} : { position: "absolute", width: px(box.width), height: px(box.height) }),
          left: px(x - origin.x),
          top: px(y - origin.y),
          right: null,
          bottom: null,
        },
      },
    ];
  });
  return [...moved, unwrap];
}
