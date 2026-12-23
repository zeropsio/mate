/**
 * Dragging rows of the layers list: after a few pixels the selected rows are in hand, the list
 * shows the gap or the row they would land in (`drop.ts`) and the canvas shows the same place on
 * the page, as a drag there does. A closed row under a held drag opens. Letting go moves them:
 * within a screen as one move, into another screen as its source put there and taken from here.
 */
import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";

import type { Box, NodeId } from "@t3tools/shared/design/model";
import { nodeSource } from "@t3tools/shared/design/tree";

import { useDesignSessionStore, type DesignSessionStore } from "../designSession";
import { dropAt, INDENT, movedNodes, movedWhole, type LayerDrop } from "./drop";
import type { LayersStore } from "./layersState";
import type { LayerRow } from "./outline";

/** How far the pointer goes before a press is a drag, in pixels. */
const DRAG_STARTS = 4;
/** How long a drag rests on a closed row before it opens. */
const OPENS_AFTER_MS = 550;
/** Near the list's top or bottom a drag scrolls it, this far a move. */
const EDGE = 28;
const EDGE_STEP = 14;

interface Dragging {
  readonly screen: string;
  readonly nodes: ReadonlyArray<NodeId>;
}

/** The insertion line on the page for a gap among a parent's children, as a canvas drag draws it. */
function gapLine(
  children: ReadonlyArray<Box>,
  axis: "row" | "column",
  index: number,
  parent: Box,
): Box {
  const thick = 2;
  const before = children[index];
  const last = children.at(-1);
  if (before) {
    return axis === "row"
      ? { x: before.x - 1 - thick, y: before.y, width: thick, height: before.height }
      : { x: before.x, y: before.y - 1 - thick, width: before.width, height: thick };
  }
  if (last) {
    return axis === "row"
      ? { x: last.x + last.width + 1, y: last.y, width: thick, height: last.height }
      : { x: last.x, y: last.y + last.height + 1, width: last.width, height: thick };
  }
  return axis === "row"
    ? { x: parent.x + 1, y: parent.y, width: thick, height: parent.height }
    : { x: parent.x, y: parent.y + 1, width: parent.width, height: thick };
}

/** Shows a drop on the canvas: its parent outlined and the gap as a line, measured by the screen's frame. */
function showOnCanvas(session: DesignSessionStore, drop: LayerDrop, still: () => boolean) {
  const state = session.getState();
  const port = state.frame(drop.screen);
  const tree = state.tree(drop.screen);
  if (!port || !tree) return;
  const children = tree.nodes.get(drop.parent)?.children ?? [];
  void port.looks([drop.parent, ...children]).then((looks) => {
    if (!still()) return;
    const byNode = new Map(looks.map((look) => [look.node, look]));
    const own = byNode.get(drop.parent);
    if (!own) return;
    const display = own.style.display ?? "";
    const direction = own.style["flex-direction"] ?? "";
    const axis =
      (display.includes("flex") && !direction.startsWith("column")) || display.includes("grid")
        ? "row"
        : "column";
    const boxes = children.flatMap((node) => {
      const look = byNode.get(node);
      return look ? [look.box] : [];
    });
    session.getState().setDrag({
      kind: "move",
      screen: drop.screen,
      nodes: [],
      by: { x: 0, y: 0 },
      drop: {
        screen: drop.screen,
        parent: drop.parent,
        index: drop.index,
        line: boxes.length === children.length ? gapLine(boxes, axis, drop.index, own.box) : null,
        outline: own.box,
      },
      guides: [],
    });
  });
}

export function useLayerDrag(input: {
  readonly layers: LayersStore;
  readonly rows: ReadonlyArray<LayerRow>;
  readonly scroller: RefObject<HTMLDivElement | null>;
  readonly everything: boolean;
}) {
  const session = useDesignSessionStore();
  const [drop, setDrop] = useState<LayerDrop | null>(null);
  /** The rows in hand, by key. */
  const [dragged, setDragged] = useState<ReadonlySet<string> | null>(null);
  const pressed = useRef<{ x: number; y: number; row: LayerRow; pointer: number } | null>(null);
  const dragging = useRef<Dragging | null>(null);
  const shown = useRef<LayerDrop | null>(null);
  const asked = useRef(0);
  const opening = useRef<{ key: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const settle = () => {
    asked.current += 1;
    if (opening.current) clearTimeout(opening.current.timer);
    opening.current = null;
    pressed.current = null;
    dragging.current = null;
    shown.current = null;
    setDrop(null);
    setDragged(null);
    const drag = session.getState().drag;
    if (drag?.kind === "move" && drag.nodes.length === 0) session.getState().setDrag(null);
  };
  // A list that goes while a drag is on leaves nothing behind on the canvas.
  useEffect(
    () => () => {
      asked.current += 1;
      if (opening.current) clearTimeout(opening.current.timer);
      const drag = session.getState().drag;
      if (drag?.kind === "move" && drag.nodes.length === 0) session.getState().setDrag(null);
    },
    [session],
  );

  const show = (next: LayerDrop | null) => {
    const before = shown.current;
    if (
      before?.screen === next?.screen &&
      before?.parent === next?.parent &&
      before?.index === next?.index &&
      before?.into === next?.into &&
      before?.line?.top === next?.line?.top &&
      before?.line?.depth === next?.line?.depth
    ) {
      return;
    }
    shown.current = next;
    setDrop(next);
    const token = ++asked.current;
    if (next === null) {
      const drag = session.getState().drag;
      if (drag?.kind === "move" && drag.nodes.length === 0) session.getState().setDrag(null);
    } else showOnCanvas(session, next, () => asked.current === token);
  };

  return {
    drop,
    dragged,
    /** A press on an element's row: it may become a drag. */
    begin: (event: PointerEvent<HTMLElement>, row: LayerRow) => {
      pressed.current = { x: event.clientX, y: event.clientY, row, pointer: event.pointerId };
    },
    /** Answers whether a drag is on: the list's own hover stands still meanwhile. */
    move: (event: PointerEvent<HTMLElement>): boolean => {
      const press = pressed.current;
      const element = input.scroller.current;
      if (!press || !element) return false;
      if (dragging.current === null) {
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_STARTS)
          return false;
        const state = session.getState();
        const selection = state.selection;
        const tree = state.tree(press.row.screen);
        if (!tree || press.row.node === null) return false;
        // The pressed row and, when it is one of the selected, all of them.
        const picked =
          selection.kind === "nodes" &&
          selection.screen === press.row.screen &&
          selection.nodes.includes(press.row.node)
            ? selection.nodes
            : [press.row.node];
        const whole = picked.map((node) => movedWhole(tree, node, input.everything));
        dragging.current = { screen: press.row.screen, nodes: movedNodes(tree, whole) };
        const keyOf = input.layers.getState().keyOf;
        setDragged(new Set(picked.map((node) => keyOf(press.row.screen, node))));
        element.setPointerCapture(press.pointer);
        state.setHover(null);
      }
      const { rows } = input;
      const bounds = element.getBoundingClientRect();
      if (event.clientY < bounds.top + EDGE) element.scrollTop -= EDGE_STEP;
      else if (event.clientY > bounds.bottom - EDGE) element.scrollTop += EDGE_STEP;
      const y = event.clientY - bounds.top + element.scrollTop;
      let at = -1;
      for (let low = 0, high = rows.length - 1; low <= high;) {
        const middle = (low + high) >> 1;
        const row = rows[middle]!;
        if (y < row.top) high = middle - 1;
        else if (y >= row.top + row.height) low = middle + 1;
        else {
          at = middle;
          break;
        }
      }
      const row = rows[at];
      if (!row) {
        show(null);
        return true;
      }
      const moved = dragging.current;
      const next = dropAt({
        rows,
        at,
        down: (y - row.top) / row.height,
        depth: Math.round((event.clientX - bounds.left - 30) / INDENT),
        identity: input.layers.getState().identity,
        everything: input.everything,
        moved: { screen: moved.screen, nodes: new Set(moved.nodes) },
      });
      show(next);
      // A closed row a drag rests on opens: the way into it.
      const closed = next?.into === row.key && row.hasChildren && !row.open ? row.key : null;
      if (opening.current?.key !== closed) {
        if (opening.current) clearTimeout(opening.current.timer);
        opening.current =
          closed === null
            ? null
            : {
                key: closed,
                timer: setTimeout(() => {
                  const layers = input.layers.getState();
                  if (row.node === null) layers.openOnly(row.screen);
                  else layers.setOpen([closed], true);
                }, OPENS_AFTER_MS),
              };
      }
      return true;
    },
    /** Answers whether a drag ended here: a press that was none is the list's to handle. */
    end: (event: PointerEvent<HTMLElement>): boolean => {
      const moved = dragging.current;
      const landing = shown.current;
      const element = input.scroller.current;
      if (element?.hasPointerCapture(event.pointerId))
        element.releasePointerCapture(event.pointerId);
      settle();
      if (moved === null) return false;
      if (landing === null) return true;
      const state = session.getState();
      if (landing.screen === moved.screen) {
        const done = state.edit(moved.screen, {
          kind: "move",
          nodes: moved.nodes,
          parent: landing.parent,
          index: landing.index,
        });
        if (!done) state.say("That layer cannot go there.");
        return true;
      }
      // Into another screen: its source goes in there and out of here.
      const text = state.files.get(moved.screen)?.text;
      const tree = state.tree(moved.screen);
      if (text === undefined || tree === null) return true;
      const html = moved.nodes.map((node) => nodeSource(text, tree, node).trim()).join("\n");
      const put = state.edit(landing.screen, {
        kind: "insert",
        parent: landing.parent,
        index: landing.index,
        html,
      });
      if (put) state.edit(moved.screen, { kind: "remove", nodes: moved.nodes });
      else state.say("That layer cannot go there.");
      return true;
    },
  };
}
