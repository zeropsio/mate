/**
 * Dragging rows of the layers list: after a few pixels the selected rows are in hand, the list
 * shows the gap or the row they would land in (`drop.ts`) and the canvas shows the same place on
 * the page, as a drag there does. A closed row under a held drag opens. Letting go moves them:
 * within a screen as one move, into another screen as its source put there and taken from here.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";

import type { Box, NodeId } from "@t3tools/shared/design/model";
import { applyEdit } from "@t3tools/shared/design/edit";
import { nodeSource } from "@t3tools/shared/design/tree";

import { useDesignSessionStore, type DesignSessionStore } from "../designSession";
import { desktopOf, SCREEN_GAP } from "@t3tools/shared/design/format";
import { sessionPages } from "../sessionPages";

import {
  dropAt,
  INDENT,
  movedNodes,
  movedWhole,
  screenDropAt,
  type LayerDrop,
  type ScreenDrop,
} from "./drop";
import { canvasRows, insideUse, placesAfterMove, rowsAfterMove, type LayerRow } from "./outline";
import type { LayersStore } from "./layersState";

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
  const tree = state.tree(drop.screen);
  if (!tree) return;
  const children = tree.nodes.get(drop.parent)?.children ?? [];
  // A drop on a page that is its picture wakes it: its frame measures the gap.
  void state
    .wake(drop.screen)
    .then((port) => port?.looks([drop.parent, ...children]) ?? [])
    .then((looks) => {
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

/**
 * While a screen's row is dragged the canvas opens the gap it would take: the screens that stand
 * from there to the end of that line make room by its width, as they will once it lands. Shown
 * with the canvas's own drag of screens, which writes nothing; `landing` null closes it again.
 */
function openGapOnCanvas(session: DesignSessionStore, moved: string, landing: ScreenDrop | null) {
  const state = session.getState();
  const own = state.places.get(moved);
  const before = landing?.before ?? null;
  if (before === null || own === undefined) {
    if (state.drag?.kind === "screens") {
      state.glideScreens();
      state.setDrag(null);
    }
    return;
  }
  const line = canvasRows([...state.places.keys()], state.places).find((row) =>
    row.files.includes(before),
  );
  const from = line?.files.indexOf(before) ?? -1;
  const pushed = (line?.files.slice(from) ?? []).filter((file) => file !== moved);
  // It opens and shuts with the canvas's own glide, as screens move when they are tidied.
  state.glideScreens();
  state.setDrag({ kind: "screens", screens: pushed, by: { x: own.width + SCREEN_GAP, y: 0 } });
}

/**
 * A screen takes its place before another (null: after the last). Screens that stand in rows change
 * their row and order in `design.json` and the canvas lays them out again; a screen dropped before
 * one a person placed takes a place beside it, as placed screens do. One change, one undo step.
 */
function moveScreen(
  session: DesignSessionStore,
  moved: string,
  before: string | null,
  rows: ReadonlyArray<LayerRow>,
) {
  const state = session.getState();
  const placed = (file: string) => state.manifest.places[file] !== undefined;
  const listed = rows.flatMap((row) => (row.node === null && !row.version ? [row.screen] : []));
  const flowing = listed.filter((file) => file === moved || !placed(file));
  const next = rowsAfterMove({ rows: state.manifest.rows, flowing, moved, before });
  if (next !== null) {
    state.changeManifest((manifest) => ({
      ...manifest,
      rows: next,
      places: Object.fromEntries(
        Object.entries(manifest.places).filter(([file]) => file !== moved),
      ),
    }));
    return;
  }
  // Among screens a person placed: its place in their line, the line closing up and making room.
  const standing = new Map([...state.places].filter(([file]) => file === moved || placed(file)));
  state.placeScreens(placesAfterMove(standing, moved, before, SCREEN_GAP), { glide: true });
}

export function useLayerDrag(input: {
  readonly layers: LayersStore;
  readonly rows: ReadonlyArray<LayerRow>;
  readonly scroller: RefObject<HTMLDivElement | null>;
  readonly everything: boolean;
}) {
  const session = useDesignSessionStore();
  const [drop, setDrop] = useState<LayerDrop | null>(null);
  /** A screen's row in hand lands between screens: its place on the canvas follows. */
  const [screenDrop, setScreenDrop] = useState<ScreenDrop | null>(null);
  const screenInHand = useRef<string | null>(null);
  const screenLanding = useRef<ScreenDrop | null>(null);
  /** The rows in hand, by key. */
  const [dragged, setDragged] = useState<ReadonlySet<string> | null>(null);
  /** What is in hand, as the ghost under the pointer says it: the pressed row and how many go with it. */
  const [inHand, setInHand] = useState<{ readonly row: LayerRow; readonly count: number } | null>(
    null,
  );
  const ghost = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: 0, y: 0, finger: false });
  /**
   * The ghost stands a little down and right of the pointer, in the layers' own float; above a
   * finger, which would hide it.
   */
  const placeGhost = () => {
    const element = ghost.current;
    const root = element?.offsetParent?.getBoundingClientRect();
    if (!element || !root) return;
    const { x, y, finger } = pointer.current;
    element.style.translate = `${String(x - root.left + 14)}px ${String(y - root.top + (finger ? -48 : 12))}px`;
  };
  // Drawn where the pointer is from its first frame, then moved with it without a render.
  useLayoutEffect(placeGhost, [inHand]);
  /** With ⌥ held the ghost wears the copy mark: letting go leaves the rows and puts their copy. */
  const markCopy = (copy: boolean) => {
    if (ghost.current && screenInHand.current === null) {
      ghost.current.toggleAttribute("data-copy", copy);
    }
  };
  // ⌥ pressed or let go with the pointer still: the mark follows the key.
  useEffect(() => {
    if (inHand === null) return;
    const onKey = (event: KeyboardEvent) => markCopy(event.altKey);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, [inHand]);
  /** A phone's screen stands after its desktop's wherever that goes, by the canvas's own rule. */
  const follows = (screen: string) => desktopOf(screen, sessionPages(session.getState())) !== null;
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
    if (screenInHand.current !== null) openGapOnCanvas(session, screenInHand.current, null);
    screenInHand.current = null;
    screenLanding.current = null;
    setScreenDrop(null);
    setDrop(null);
    setDragged(null);
    setInHand(null);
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
      if (screenInHand.current !== null && drag?.kind === "screens")
        session.getState().setDrag(null);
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
    screenDrop,
    dragged,
    inHand,
    ghost,
    /** The drag goes, nothing moved: a held finger's menu opened, or the system took the touch. */
    cancel: settle,
    /** A press on an element's row: it may become a drag. */
    begin: (event: PointerEvent<HTMLElement>, row: LayerRow) => {
      pressed.current = { x: event.clientX, y: event.clientY, row, pointer: event.pointerId };
    },
    /** Answers whether a drag is on: the list's own hover stands still meanwhile. */
    move: (event: PointerEvent<HTMLElement>): boolean => {
      const press = pressed.current;
      const element = input.scroller.current;
      if (!press || !element) return false;
      if (dragging.current === null && screenInHand.current === null) {
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_STARTS)
          return false;
        // A version follows its screen and a phone's screen its desktop's: only a screen of its
        // own is put in order.
        if (press.row.node === null && (press.row.version || follows(press.row.screen))) {
          return false;
        }
        if (press.row.node === null) {
          screenInHand.current = press.row.screen;
          element.setPointerCapture(press.pointer);
          session.getState().setHover(null);
          setDragged(new Set([press.row.key]));
          setInHand({ row: press.row, count: 1 });
        }
      }
      if (dragging.current === null && screenInHand.current === null) {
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
        // What a use's component draws is the component's to move: its rows are never in hand.
        if (picked.some(insideUse)) return false;
        const whole = picked.map((node) => movedWhole(tree, node, input.everything));
        dragging.current = { screen: press.row.screen, nodes: movedNodes(tree, whole) };
        const keyOf = input.layers.getState().keyOf;
        setDragged(new Set(picked.map((node) => keyOf(press.row.screen, node))));
        setInHand({ row: press.row, count: picked.length });
        element.setPointerCapture(press.pointer);
        state.setHover(null);
      }
      const { rows } = input;
      pointer.current = {
        x: event.clientX,
        y: event.clientY,
        finger: event.pointerType === "touch",
      };
      placeGhost();
      markCopy(event.altKey);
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
      if (screenInHand.current !== null) {
        const landing = row
          ? screenDropAt(rows, at, (y - row.top) / row.height, screenInHand.current, follows)
          : null;
        if (
          landing?.before !== screenLanding.current?.before ||
          landing?.top !== screenLanding.current?.top
        ) {
          screenLanding.current = landing;
          setScreenDrop(landing);
          openGapOnCanvas(session, screenInHand.current, landing);
        }
        return true;
      }
      if (!row) {
        show(null);
        return true;
      }
      const moved = dragging.current!;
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
      const screen = screenInHand.current;
      const between = screenLanding.current;
      const element = input.scroller.current;
      if (element?.hasPointerCapture(event.pointerId))
        element.releasePointerCapture(event.pointerId);
      settle();
      const state = session.getState();
      if (screen !== null) {
        if (between !== null) moveScreen(session, screen, between.before, input.rows);
        return true;
      }
      if (moved === null) return false;
      if (landing === null) return true;
      // With ⌥ held the rows stay and their copy lands: their source put in at the gap.
      if (event.altKey) {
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
        if (!put) state.say("That layer cannot go there.");
        return true;
      }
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
      // One change of both screens, so one undo step puts the rows back where they were. The
      // rows are taken from the text they were read in: written meanwhile, the move is refused.
      const put = state.changeDesign({
        screen: {
          file: landing.screen,
          edits: [{ kind: "insert", parent: landing.parent, index: landing.index, html }],
        },
        files: [
          {
            file: moved.screen,
            apply: (now) =>
              now === text
                ? applyEdit(now, { kind: "remove", nodes: moved.nodes })?.text
                : undefined,
            refused: "That layer changed meanwhile: it was not moved.",
          },
        ],
      });
      if (!put) state.say("That layer cannot go there.");
      return true;
    },
  };
}
