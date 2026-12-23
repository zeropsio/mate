/**
 * Every hand on the canvas: the pointer, the trackpad, the keys and the clipboard. Pointer events
 * belong to the stage, never to a screen's frame: a press asks the frame what lies under it. Keys
 * act only while the stage has the focus, never while typing elsewhere.
 */
import { useEffect } from "react";

import type { Box, NodeId, Point, ScreenEdit, ScreenTree } from "@t3tools/shared/design/model";
import { nodeSource } from "@t3tools/shared/design/tree";
import { failureWords } from "@t3tools/shared/failureWords";

import {
  NOTHING_SELECTED,
  screenBox,
  type CanvasSelection,
  type CanvasTool,
  type DesignSessionStore,
} from "../designSession";
import type { NodeLook } from "../frame/protocol";
import {
  boxBetween,
  contains,
  dropAmong,
  intersects,
  pickNode,
  pressable,
  resizeBox,
  snapBox,
  toWorld,
  type ResizeHandle,
} from "./geometry";

/** How far a press moves before it counts as a drag, in the stage's pixels. */
const DRAG_START = 3;
/** How soon a second press counts as a double one. */
const DOUBLE_PRESS_MS = 400;
/** How close an edge snaps, in the stage's pixels. */
const SNAP = 5;

const TOOL_KEYS: Readonly<Record<string, CanvasTool>> = {
  KeyV: "move",
  KeyK: "scale",
  KeyH: "hand",
  KeyR: "rectangle",
  KeyO: "ellipse",
  KeyF: "frame",
  KeyA: "frame",
  KeyT: "text",
  KeyN: "note",
};

/** Elements that hold others, where a drawn shape goes in. */
const CONTAINERS = new Set([
  "body",
  "div",
  "section",
  "main",
  "header",
  "footer",
  "nav",
  "aside",
  "article",
  "form",
  "li",
]);

type Gesture =
  | { kind: "pan"; from: Point; view: { x: number; y: number } }
  | {
      kind: "press";
      from: Point;
      world: Point;
      then: "move" | "marquee" | "screens" | "none";
      screen: string | null;
    }
  | {
      kind: "move";
      from: Point;
      screen: string;
      nodes: ReadonlyArray<NodeId>;
      looks: ReadonlyArray<NodeLook>;
      free: boolean;
      duplicate: boolean;
      parent: NodeId | null;
      parentBox: Box | null;
      axis: "row" | "column";
      siblings: ReadonlyArray<{ index: number; box: Box }>;
      others: ReadonlyArray<Box>;
    }
  | {
      kind: "resize";
      from: Point;
      screen: string;
      nodes: ReadonlyArray<NodeId>;
      handle: ResizeHandle;
      start: Box;
      looks: ReadonlyArray<NodeLook>;
      scale: boolean;
    }
  | { kind: "screens"; from: Point; screens: ReadonlyArray<string> }
  | {
      kind: "marquee";
      from: Point;
      screen: string | null;
      candidates: ReadonlyArray<{ id: string; box: Box }>;
    }
  | { kind: "draw"; from: Point; tool: CanvasTool };

/** A length as written into a file: whole pixels, as a designer sets them. */
const px = (value: number) => `${Math.round(value)}px`;
const escapeText = (text: string) =>
  text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA");

export interface CanvasHandsOptions {
  /** ⌘K: ask the Mate about what is selected. */
  readonly onAsk?: (() => void) | undefined;
  /** ⌘F: find a layer. */
  readonly onFind?: (() => void) | undefined;
  /** ⌘P: the canvas's command list. */
  readonly onCommands?: (() => void) | undefined;
}

export function useCanvasHands(
  stage: HTMLElement | null,
  store: DesignSessionStore,
  options: CanvasHandsOptions,
) {
  const { onAsk, onFind, onCommands } = options;
  useEffect(() => {
    if (!stage) return;
    const s = () => store.getState();
    const localOf = (event: { clientX: number; clientY: number }): Point => {
      const rect = stage.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const worldOf = (point: Point) => toWorld(s().view, point);
    const screenAt = (world: Point): { file: string; box: Box } | null => {
      const state = s();
      for (const file of state.screens.toReversed()) {
        const box = screenBox(state, file);
        if (box && contains(box, world)) return { file, box };
      }
      return null;
    };
    const inScreen = (file: string, world: Point): Point => {
      const box = screenBox(s(), file);
      return box ? { x: world.x - box.x, y: world.y - box.y } : world;
    };
    const treeOf = (file: string): ScreenTree | null => s().tree(file);
    const tool = () => s().heldTool ?? s().tool;
    const selectedNodes = (): { screen: string; nodes: ReadonlyArray<NodeId> } | null => {
      const selection = s().selection;
      return selection.kind === "nodes" ? selection : null;
    };

    let gesture: Gesture | null = null;
    let pressToken = 0;
    let lastPress: { at: number; x: number; y: number } | null = null;

    // ── Hover ────────────────────────────────────────────────────────────────────────────────
    let hoverPoint: { local: Point; target: EventTarget | null; meta: boolean } | null = null;
    let hoverQueued = false;
    let hoverAsking = false;
    const hover = async () => {
      hoverQueued = false;
      if (!hoverPoint || gesture || hoverAsking) return;
      const { local, target, meta } = hoverPoint;
      const title = (target as Element | null)?.closest?.("[data-screen-title]");
      if (title) {
        s().setHover({ screen: title.getAttribute("data-screen-title")!, node: null, box: null });
        return;
      }
      if ((target as Element | null)?.closest?.("[data-canvas-chrome]")) return;
      const world = worldOf(local);
      const at = screenAt(world);
      if (!at || tool() === "hand") {
        s().setHover(null);
        return;
      }
      const port = s().frame(at.file);
      const tree = treeOf(at.file);
      if (!port || !tree) return;
      hoverAsking = true;
      const chain = await port.hit(inScreen(at.file, world));
      hoverAsking = false;
      if (gesture) return;
      const node = pickNode({
        chain: meta ? chain.map((c) => c.node) : pressable(chain, tree, at.box),
        selection: s().selection,
        screen: at.file,
        tree,
        mode: meta ? "deepest" : "outer",
      });
      s().setHover({
        screen: at.file,
        node,
        box: chain.find((c) => c.node === node)?.box ?? null,
      });
    };
    const queueHover = () => {
      if (hoverQueued) return;
      hoverQueued = true;
      requestAnimationFrame(() => void hover());
    };

    // ── Starting a drag ──────────────────────────────────────────────────────────────────────
    const startMove = async (
      from: Point,
      screen: string,
      nodes: ReadonlyArray<NodeId>,
      duplicate: boolean,
    ) => {
      const port = s().frame(screen);
      const tree = treeOf(screen);
      if (!port || !tree || nodes.length === 0) return;
      const parent = tree.nodes.get(nodes[0]!)?.parent ?? null;
      const siblingIds = parent ? (tree.nodes.get(parent)?.children ?? []) : [];
      const asked = await port.looks([...new Set([...nodes, ...siblingIds])]);
      const byNode = new Map(asked.map((look) => [look.node, look]));
      const looks = nodes.flatMap((node) => byNode.get(node) ?? []);
      const first = looks[0];
      if (!first) return;
      const free = first.position === "absolute" || first.position === "fixed";
      const axis =
        first.parentLayout === "column" || first.parentLayout === "flow" ? "column" : "row";
      const siblings = siblingIds.flatMap((id, index) => {
        if (nodes.includes(id)) return [];
        const look = byNode.get(id);
        return look ? [{ index, box: look.box }] : [];
      });
      gesture = {
        kind: "move",
        from,
        screen,
        nodes,
        looks,
        free,
        duplicate,
        parent,
        parentBox: first.parent?.box ?? null,
        axis,
        siblings,
        others: [...siblings.map((sib) => sib.box), ...(first.parent ? [first.parent.box] : [])],
      };
    };

    const startMarquee = async (from: Point, screen: string | null) => {
      if (!screen) {
        const state = s();
        gesture = {
          kind: "marquee",
          from,
          screen: null,
          candidates: state.screens.flatMap((file) => {
            const box = screenBox(state, file);
            return box ? [{ id: file, box }] : [];
          }),
        };
        return;
      }
      const tree = treeOf(screen);
      const port = s().frame(screen);
      const at = screenBox(s(), screen);
      if (!tree || !port || !at) return;
      const top = tree.nodes.get(tree.body)?.children ?? [];
      const looks = await port.looks(top);
      gesture = {
        kind: "marquee",
        from,
        screen,
        candidates: looks.map((look) => ({
          id: look.node,
          box: { ...look.box, x: look.box.x + at.x, y: look.box.y + at.y },
        })),
      };
    };

    // ── Pointer ──────────────────────────────────────────────────────────────────────────────
    const onPointerDown = (event: PointerEvent) => {
      if ((event.target as Element).closest("[data-canvas-chrome]")) return;
      if (event.button !== 0 && event.button !== 1) return;
      stage.focus({ preventScroll: true });
      const local = localOf(event);
      const world = worldOf(local);
      const state = s();
      const token = ++pressToken;
      stage.setPointerCapture(event.pointerId);
      if (state.editingText) {
        s().setEditingText(null);
      }
      if (event.button === 1 || tool() === "hand") {
        gesture = { kind: "pan", from: local, view: { x: state.view.x, y: state.view.y } };
        return;
      }
      if (tool() === "zoom") {
        s().zoomAt(local, event.altKey ? 0.5 : 2);
        return;
      }
      const handle = (event.target as Element)
        .closest("[data-handle]")
        ?.getAttribute("data-handle");
      const picked = selectedNodes();
      if (handle && picked && state.mayEdit) {
        const port = s().frame(picked.screen);
        if (!port) return;
        void port.looks(picked.nodes).then((looks) => {
          if (token !== pressToken) return;
          const boxes = looks.map((l) => l.box);
          const start = boxes.length === 1 ? boxes[0]! : unionBoxes(boxes);
          gesture = {
            kind: "resize",
            from: local,
            screen: picked.screen,
            nodes: picked.nodes,
            handle: handle as ResizeHandle,
            start,
            looks,
            scale: tool() === "scale",
          };
        });
        return;
      }
      const title = (event.target as Element)
        .closest("[data-screen-title]")
        ?.getAttribute("data-screen-title");
      if (title) {
        const already = state.selection.kind === "screens" ? state.selection.screens : [];
        const screens = event.shiftKey
          ? already.includes(title)
            ? already.filter((f) => f !== title)
            : [...already, title]
          : already.includes(title)
            ? already
            : [title];
        s().select(screens.length > 0 ? { kind: "screens", screens } : NOTHING_SELECTED);
        gesture = {
          kind: "press",
          from: local,
          world,
          then: state.mayEdit ? "screens" : "none",
          screen: title,
        };
        return;
      }
      const drawing = tool();
      if (drawing === "rectangle" || drawing === "ellipse" || drawing === "frame") {
        if (state.mayEdit) gesture = { kind: "draw", from: local, tool: drawing };
        return;
      }
      if (drawing === "text" || drawing === "note") {
        gesture = { kind: "press", from: local, world, then: "none", screen: null };
        return;
      }
      const at = screenAt(world);
      if (!at) {
        if (!event.shiftKey) s().select(NOTHING_SELECTED);
        gesture = { kind: "press", from: local, world, then: "marquee", screen: null };
        return;
      }
      gesture = { kind: "press", from: local, world, then: "none", screen: at.file };
      const port = s().frame(at.file);
      const tree = treeOf(at.file);
      if (!port || !tree) return;
      // A pointer event's own count is always 0: a second press near and soon is a double one.
      const now = performance.now();
      const double =
        lastPress !== null &&
        now - lastPress.at < DOUBLE_PRESS_MS &&
        Math.hypot(local.x - lastPress.x, local.y - lastPress.y) < DRAG_START * 2;
      lastPress = double ? null : { at: now, x: local.x, y: local.y };
      const mode = event.metaKey || event.ctrlKey ? "deepest" : double ? "deeper" : "outer";
      const shift = event.shiftKey;
      const alt = event.altKey;
      void port.hit(inScreen(at.file, world)).then((chain) => {
        if (token !== pressToken) return;
        const current = s().selection;
        const node = pickNode({
          chain: mode === "deepest" ? chain.map((c) => c.node) : pressable(chain, tree, at.box),
          selection: current,
          screen: at.file,
          tree,
          mode,
        });
        if (!node) {
          if (!shift) s().select({ kind: "screens", screens: [at.file] });
          if (gesture?.kind === "press") gesture = { ...gesture, then: "marquee" };
          return;
        }
        const wasSelected =
          current.kind === "nodes" && current.screen === at.file ? current.nodes : [];
        // A double press on words already selected types in place.
        if (
          mode === "deeper" &&
          wasSelected.includes(node) &&
          tree.nodes.get(node)?.typable === true &&
          s().mayEdit
        ) {
          s().setEditingText({ screen: at.file, node });
          gesture = null;
          return;
        }
        let nodes: ReadonlyArray<NodeId>;
        if (shift) {
          nodes = wasSelected.includes(node)
            ? wasSelected.filter((n) => n !== node)
            : [...wasSelected, node];
        } else nodes = wasSelected.includes(node) ? wasSelected : [node];
        s().select(nodes.length > 0 ? { kind: "nodes", screen: at.file, nodes } : NOTHING_SELECTED);
        if (gesture?.kind === "press" && nodes.includes(node) && s().mayEdit) {
          gesture = { ...gesture, then: "move" };
          if (alt) (gesture as { duplicate?: boolean }).duplicate = true;
        }
      });
    };

    const onPointerMove = (event: PointerEvent) => {
      const local = localOf(event);
      if (!gesture) {
        hoverPoint = { local, target: event.target, meta: event.metaKey || event.ctrlKey };
        queueHover();
        return;
      }
      const zoom = s().view.zoom;
      const dx = (local.x - gesture.from.x) / zoom;
      const dy = (local.y - gesture.from.y) / zoom;
      switch (gesture.kind) {
        case "pan":
          s().setView({
            ...s().view,
            x: gesture.view.x + local.x - gesture.from.x,
            y: gesture.view.y + local.y - gesture.from.y,
          });
          return;
        case "press": {
          if (Math.hypot(local.x - gesture.from.x, local.y - gesture.from.y) < DRAG_START) return;
          const press = gesture;
          gesture = null;
          s().setHover(null);
          if (press.then === "move") {
            const picked = selectedNodes();
            const duplicate = (press as { duplicate?: boolean }).duplicate === true;
            if (picked) void startMove(press.from, picked.screen, picked.nodes, duplicate);
          } else if (press.then === "marquee") {
            void startMarquee(press.from, press.screen);
          } else if (press.then === "screens") {
            const selection = s().selection;
            if (selection.kind === "screens")
              gesture = { kind: "screens", from: press.from, screens: selection.screens };
          }
          return;
        }
        case "move": {
          const by = { x: dx, y: dy };
          const port = s().frame(gesture.screen);
          if (gesture.free) {
            const start = unionBoxes(gesture.looks.map((l) => l.box));
            const moved = { ...start, x: start.x + dx, y: start.y + dy };
            const snapped = event.metaKey
              ? { dx: 0, dy: 0, guides: [] }
              : snapBox(moved, gesture.others, SNAP / zoom);
            const total = { x: dx + snapped.dx, y: dy + snapped.dy };
            port?.post({
              kind: "preview",
              nodes: gesture.nodes,
              set: { translate: `${total.x}px ${total.y}px`, "z-index": "2147483647" },
            });
            s().setDrag({
              kind: "move",
              screen: gesture.screen,
              nodes: gesture.nodes,
              by: total,
              drop: null,
              guides: snapped.guides,
            });
            return;
          }
          port?.post({
            kind: "preview",
            nodes: gesture.nodes,
            set: {
              translate: `${dx}px ${dy}px`,
              opacity: "0.85",
              // Above its siblings while it travels; in flow, relative changes no place.
              position: "relative",
              "z-index": "2147483647",
            },
          });
          const start = gesture.looks[0]!.box;
          const point = { x: start.x + start.width / 2 + dx, y: start.y + start.height / 2 + dy };
          const drop =
            gesture.parent && gesture.parentBox
              ? {
                  parent: gesture.parent,
                  ...dropAmong(gesture.siblings, gesture.axis, point, gesture.parentBox),
                }
              : null;
          s().setDrag({
            kind: "move",
            screen: gesture.screen,
            nodes: gesture.nodes,
            by,
            drop,
            guides: [],
          });
          return;
        }
        case "resize": {
          const box = resizeBox(
            gesture.start,
            gesture.handle,
            { x: dx, y: dy },
            event.shiftKey || gesture.scale,
            event.altKey,
          );
          s().setDrag({ kind: "resize", screen: gesture.screen, nodes: gesture.nodes, box });
          s().preview(gesture.screen, {
            kind: "style",
            nodes: gesture.nodes,
            set: resizeStyle(gesture, box),
          });
          return;
        }
        case "screens":
          s().setDrag({ kind: "screens", screens: gesture.screens, by: { x: dx, y: dy } });
          return;
        case "marquee":
        case "draw": {
          const from = worldOf(gesture.from);
          const to = worldOf(local);
          if (gesture.kind === "draw") s().setDrag({ kind: "draw", tool: gesture.tool, from, to });
          else s().setDrag({ kind: "marquee", from, to });
          return;
        }
      }
    };

    const onPointerUp = (event: PointerEvent) => {
      const done = gesture;
      gesture = null;
      if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
      const drag = s().drag;
      s().setDrag(null);
      if (!done) return;
      const local = localOf(event);
      const world = worldOf(local);
      switch (done.kind) {
        case "press":
          if (tool() === "text" && s().mayEdit) placeText(world);
          else if (tool() === "note" && s().mayEdit) placeNote(world);
          return;
        case "move":
          finishMove(done, drag);
          return;
        case "resize":
          if (drag?.kind === "resize") {
            s().preview(done.screen, null);
            s().edit(done.screen, {
              kind: "style",
              nodes: done.nodes,
              set: resizeStyle(done, drag.box),
            });
          }
          return;
        case "screens":
          if (drag?.kind === "screens") {
            const state = s();
            const moves = new Map<string, Point>();
            for (const file of done.screens) {
              const place = state.places.get(file);
              if (place)
                moves.set(file, {
                  x: Math.round(place.x + drag.by.x),
                  y: Math.round(place.y + drag.by.y),
                });
            }
            s().placeScreens(moves);
          }
          return;
        case "marquee": {
          if (drag?.kind !== "marquee") return;
          const area = boxBetween(drag.from, drag.to);
          const hit = done.candidates.filter((c) => intersects(c.box, area)).map((c) => c.id);
          const previous = event.shiftKey ? s().selection : NOTHING_SELECTED;
          if (done.screen) {
            const kept =
              previous.kind === "nodes" && previous.screen === done.screen ? previous.nodes : [];
            const nodes = [...new Set([...kept, ...hit])];
            s().select(
              nodes.length > 0
                ? { kind: "nodes", screen: done.screen, nodes }
                : { kind: "screens", screens: [done.screen] },
            );
          } else {
            const kept = previous.kind === "screens" ? previous.screens : [];
            const screens = [...new Set([...kept, ...hit])];
            s().select(screens.length > 0 ? { kind: "screens", screens } : NOTHING_SELECTED);
          }
          return;
        }
        case "draw":
          if (drag?.kind === "draw") void placeShape(done.tool, drag.from, drag.to);
          return;
        case "pan":
          return;
      }
    };

    const finishMove = (
      done: Extract<Gesture, { kind: "move" }>,
      drag: ReturnType<typeof s>["drag"],
    ) => {
      const session = s();
      if (drag?.kind !== "move") {
        session.preview(done.screen, null);
        return;
      }
      if (done.free) {
        const set = (look: NodeLook): Record<string, string> => {
          const left = Number.parseFloat(look.style.left ?? "");
          const top = Number.parseFloat(look.style.top ?? "");
          const parentBox = look.parent?.box ?? { x: 0, y: 0 };
          return {
            left: px((Number.isFinite(left) ? left : look.box.x - parentBox.x) + drag.by.x),
            top: px((Number.isFinite(top) ? top : look.box.y - parentBox.y) + drag.by.y),
          };
        };
        let nodes = done.nodes;
        if (done.duplicate) {
          const copies = session.edit(done.screen, { kind: "duplicate", nodes });
          if (!copies) return;
          nodes = copies.selection;
        }
        session.preview(done.screen, null);
        // One edit per element: each keeps its own offset.
        const edits: ScreenEdit[] = nodes.map((node, i) => ({
          kind: "style",
          nodes: [node],
          set: set(done.looks[i] ?? done.looks[0]!),
        }));
        session.edit(done.screen, edits);
        return;
      }
      session.preview(done.screen, null);
      const drop = drag.drop;
      if (!drop) return;
      const tree = treeOf(done.screen);
      const children = tree?.nodes.get(drop.parent)?.children ?? [];
      const currentIndex = children.indexOf(done.nodes[0]!);
      if (
        !done.duplicate &&
        (drop.index === currentIndex || drop.index === currentIndex + done.nodes.length)
      )
        return;
      // The copies come in after the originals, which stay; the copies move. A place after the
      // originals moves on by as many as were copied.
      const nodes = done.duplicate
        ? session.edit(done.screen, { kind: "duplicate", nodes: done.nodes })?.selection
        : done.nodes;
      if (!nodes) return;
      const index =
        done.duplicate && drop.index >= currentIndex + done.nodes.length
          ? drop.index + nodes.length
          : drop.index;
      if (!session.edit(done.screen, { kind: "move", nodes, parent: drop.parent, index })) {
        session.say("That element cannot go there.");
      }
    };

    // ── Making things ────────────────────────────────────────────────────────────────────────
    /** The element a new one goes in at a point, with its layout and where it stands. */
    const placeAt = async (
      world: Point,
    ): Promise<{
      screen: string;
      parent: NodeId;
      index: number;
      look: NodeLook | null;
      local: Point;
    } | null> => {
      const at = screenAt(world);
      if (!at) return null;
      const tree = treeOf(at.file);
      const port = s().frame(at.file);
      if (!tree || !port) return null;
      const local = inScreen(at.file, world);
      const chain = (await port.hit(local)).map((c) => c.node);
      const parent =
        chain.toReversed().find((node) => CONTAINERS.has(tree.nodes.get(node)?.tag ?? "")) ??
        tree.body;
      const [look] = await port.looks([parent]);
      return {
        screen: at.file,
        parent,
        index: tree.nodes.get(parent)?.children.length ?? 0,
        look: look ?? null,
        local,
      };
    };

    const insertAt = async (world: Point, size: Box | null, html: (place: string) => string) => {
      const target = await placeAt(world);
      if (!target) {
        s().say("Draw inside a screen.");
        return null;
      }
      const flowing = target.look && /flex|grid/u.test(target.look.style.display ?? "");
      const origin = target.look?.box ?? { x: 0, y: 0 };
      const isBody = target.parent === s().tree(target.screen)?.body;
      const place = flowing
        ? "shrink-0"
        : `absolute left-[${Math.round((size?.x ?? target.local.x) - (isBody ? 0 : origin.x))}px] top-[${Math.round((size?.y ?? target.local.y) - (isBody ? 0 : origin.y))}px]`;
      const edits: ScreenEdit[] = [];
      if (!flowing && !isBody && target.look?.position === "static") {
        edits.push({ kind: "style", nodes: [target.parent], set: { position: "relative" } });
      }
      edits.push({ kind: "insert", parent: target.parent, index: target.index, html: html(place) });
      return { screen: target.screen, applied: s().edit(target.screen, edits) };
    };

    const placeShape = async (shape: CanvasTool, from: Point, to: Point) => {
      const at = screenAt(from);
      if (!at) {
        s().say("Draw inside a screen.");
        return;
      }
      const box = boxBetween(inScreen(at.file, from), inScreen(at.file, to));
      const width = Math.max(8, Math.round(box.width < 2 ? 100 : box.width));
      const height = Math.max(8, Math.round(box.height < 2 ? 100 : box.height));
      const look =
        shape === "ellipse"
          ? "rounded-full bg-neutral-300"
          : shape === "frame"
            ? "flex flex-col bg-white"
            : "bg-neutral-300";
      const name = shape === "frame" ? "Frame" : shape === "ellipse" ? "Ellipse" : "Rectangle";
      await insertAt(
        from,
        box,
        (place) =>
          `<div class="${place} h-[${height}px] w-[${width}px] ${look}" data-name="${name}"></div>`,
      );
      s().setTool("move");
    };

    const placeText = (world: Point) => {
      void insertAt(world, null, (place) => `<p class="${place} text-base">Text</p>`).then(
        (made) => {
          const node = made?.applied?.selection[0];
          if (made && node) s().setEditingText({ screen: made.screen, node });
          s().setTool("move");
        },
      );
    };

    const placeNote = (world: Point) => {
      const id = `note-${Date.now().toString(36)}`;
      s().changeManifest((manifest) => ({
        ...manifest,
        notes: [
          ...manifest.notes,
          {
            id,
            text: "",
            by: "You",
            at: new Date().toISOString(),
            screen: null,
            x: Math.round(world.x),
            y: Math.round(world.y),
            done: false,
            replies: [],
          },
        ],
      }));
      s().setTool("move");
    };

    // ── Wheel and pinch ──────────────────────────────────────────────────────────────────────
    const onWheel = (event: WheelEvent) => {
      if ((event.target as Element).closest("[data-canvas-chrome]")) return;
      event.preventDefault();
      const local = localOf(event);
      if (event.ctrlKey || event.metaKey) {
        // A pinch arrives as a wheel with ctrl and small steps; a mouse wheel with ⌘ in large ones.
        const step = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
        s().zoomAt(
          local,
          Math.exp(-Math.max(-60, Math.min(60, step)) * (event.ctrlKey ? 0.01 : 0.004)),
        );
      } else {
        const scale = event.deltaMode === 1 ? 16 : 1;
        const shiftOnly = event.shiftKey && event.deltaX === 0;
        s().panBy(
          shiftOnly ? -event.deltaY * scale : -event.deltaX * scale,
          shiftOnly ? 0 : -event.deltaY * scale,
        );
      }
      hoverPoint = { local, target: event.target, meta: event.metaKey };
      queueHover();
    };
    const stopGesture = (event: Event) => event.preventDefault();

    // ── Keys ─────────────────────────────────────────────────────────────────────────────────
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.target !== stage) return;
      const meta = event.metaKey || event.ctrlKey;
      const state = s();
      const picked = selectedNodes();
      const code = event.code;
      const act = () => {
        event.preventDefault();
        event.stopPropagation();
      };
      if (code === "Space" && !event.repeat) {
        act();
        s().holdTool("hand");
        return;
      }
      if (code === "KeyZ" && !meta && !event.repeat) {
        act();
        s().holdTool("zoom");
        return;
      }
      if (meta && code === "KeyZ") {
        act();
        if (event.shiftKey) s().redoChange();
        else s().undoChange();
        return;
      }
      if (meta && code === "KeyY") {
        act();
        s().redoChange();
        return;
      }
      if (meta && code === "KeyK") {
        act();
        onAsk?.();
        return;
      }
      if (meta && code === "KeyF") {
        act();
        onFind?.();
        return;
      }
      if (meta && code === "KeyP") {
        act();
        onCommands?.();
        return;
      }
      if (meta && (code === "Digit0" || code === "Numpad0")) {
        act();
        s().zoomTo(1);
        return;
      }
      if (meta && (code === "Equal" || code === "NumpadAdd")) {
        act();
        s().zoomTo(state.view.zoom * 2);
        return;
      }
      if (meta && (code === "Minus" || code === "NumpadSubtract")) {
        act();
        s().zoomTo(state.view.zoom / 2);
        return;
      }
      if (event.shiftKey && !meta && code === "Digit1") {
        act();
        s().fit();
        return;
      }
      if (event.shiftKey && !meta && code === "Digit2") {
        act();
        s().fitSelection();
        return;
      }
      if (event.shiftKey && !meta && code === "Digit0") {
        act();
        s().zoomTo(1);
        return;
      }
      if (meta && code === "KeyA") {
        act();
        selectAll();
        return;
      }
      if (code === "Escape") {
        act();
        goOut();
        return;
      }
      if (code === "Enter" && !meta) {
        act();
        goIn(event.shiftKey);
        return;
      }
      if (!state.mayEdit) return;
      if (code === "Backspace" || code === "Delete") {
        act();
        if (picked) s().edit(picked.screen, { kind: "remove", nodes: picked.nodes });
        else if (state.selection.kind === "screens") s().removeFiles(state.selection.screens);
        return;
      }
      if (meta && code === "KeyD") {
        act();
        if (picked) s().edit(picked.screen, { kind: "duplicate", nodes: picked.nodes });
        return;
      }
      if (meta && code === "KeyG") {
        act();
        if (!picked) return;
        if (event.shiftKey) {
          for (const node of picked.nodes) s().edit(picked.screen, { kind: "unwrap", node });
        } else {
          s().edit(picked.screen, {
            kind: "wrap",
            nodes: picked.nodes,
            style: event.altKey ? { display: "flex", "flex-direction": "column" } : {},
          });
        }
        return;
      }
      if (event.shiftKey && !meta && code === "KeyA") {
        act();
        if (picked) void addFlexLayout(picked.screen, picked.nodes);
        return;
      }
      if (event.shiftKey && !meta && (code === "KeyH" || code === "KeyV")) {
        act();
        if (picked) void flip(picked.screen, picked.nodes, code === "KeyH" ? "x" : "y");
        return;
      }
      if (
        event.altKey &&
        !meta &&
        ["KeyW", "KeyA", "KeyS", "KeyD", "KeyH", "KeyV"].includes(code)
      ) {
        act();
        if (picked) void align(picked.screen, picked.nodes, code);
        return;
      }
      if (meta && (code === "BracketLeft" || code === "BracketRight")) {
        act();
        if (picked)
          order(
            picked.screen,
            picked.nodes,
            code === "BracketRight" ? 1 : -1,
            event.altKey || event.shiftKey,
          );
        return;
      }
      if (code.startsWith("Arrow")) {
        act();
        if (picked) void nudge(picked.screen, picked.nodes, code, event.shiftKey ? 10 : 1);
        return;
      }
      if (!meta && !event.altKey && !event.shiftKey) {
        const next = TOOL_KEYS[code];
        if (next) {
          act();
          s().setTool(next);
        }
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space" || event.code === "KeyZ") s().holdTool(null);
    };
    const onBlur = () => s().holdTool(null);

    const selectAll = () => {
      const state = s();
      const picked = selectedNodes();
      if (picked) {
        const tree = treeOf(picked.screen);
        const parent = tree?.nodes.get(picked.nodes[0]!)?.parent;
        const siblings = parent ? (tree?.nodes.get(parent)?.children ?? []) : [];
        s().select({ kind: "nodes", screen: picked.screen, nodes: siblings });
        return;
      }
      if (state.selection.kind === "screens" && state.selection.screens.length === 1) {
        const screen = state.selection.screens[0]!;
        const tree = treeOf(screen);
        const top = tree?.nodes.get(tree.body)?.children ?? [];
        if (top.length > 0) s().select({ kind: "nodes", screen, nodes: top });
        return;
      }
      s().select({ kind: "screens", screens: state.screens });
    };

    const goOut = () => {
      const state = s();
      if (state.heldTool) s().holdTool(null);
      if (state.tool !== "move") {
        s().setTool("move");
        return;
      }
      const selection: CanvasSelection = state.selection;
      if (selection.kind === "nodes") {
        const tree = treeOf(selection.screen);
        const parent = tree?.nodes.get(selection.nodes[0]!)?.parent ?? null;
        if (!tree || !parent || parent === tree.body)
          s().select({ kind: "screens", screens: [selection.screen] });
        else s().select({ kind: "nodes", screen: selection.screen, nodes: [parent] });
        return;
      }
      s().select(NOTHING_SELECTED);
    };

    const goIn = (toParent: boolean) => {
      const state = s();
      const selection = state.selection;
      if (selection.kind === "screens" && selection.screens.length === 1 && !toParent) {
        const screen = selection.screens[0]!;
        const tree = treeOf(screen);
        const top = tree?.nodes.get(tree.body)?.children ?? [];
        if (top.length > 0) s().select({ kind: "nodes", screen, nodes: top });
        return;
      }
      if (selection.kind !== "nodes") return;
      const tree = treeOf(selection.screen);
      if (!tree) return;
      if (toParent) {
        goOut();
        return;
      }
      const only = selection.nodes.length === 1 ? tree.nodes.get(selection.nodes[0]!) : undefined;
      if (only?.typable && state.mayEdit) {
        s().setEditingText({ screen: selection.screen, node: only.id });
        return;
      }
      const children = selection.nodes.flatMap((node) => tree.nodes.get(node)?.children ?? []);
      if (children.length > 0)
        s().select({ kind: "nodes", screen: selection.screen, nodes: children });
    };

    const looksOf = async (screen: string, nodes: ReadonlyArray<NodeId>) =>
      (await s().frame(screen)?.looks(nodes)) ?? [];

    const nudge = async (
      screen: string,
      nodes: ReadonlyArray<NodeId>,
      code: string,
      by: number,
    ) => {
      const looks = await looksOf(screen, nodes);
      const first = looks[0];
      if (!first) return;
      const dx = code === "ArrowLeft" ? -by : code === "ArrowRight" ? by : 0;
      const dy = code === "ArrowUp" ? -by : code === "ArrowDown" ? by : 0;
      if (first.position === "absolute" || first.position === "fixed") {
        s().edit(
          screen,
          looks.map((look) => {
            const parent = look.parent?.box ?? { x: 0, y: 0 };
            const left = Number.parseFloat(look.style.left ?? "");
            const top = Number.parseFloat(look.style.top ?? "");
            return {
              kind: "style" as const,
              nodes: [look.node],
              set: {
                left: px((Number.isFinite(left) ? left : look.box.x - parent.x) + dx),
                top: px((Number.isFinite(top) ? top : look.box.y - parent.y) + dy),
              },
            };
          }),
        );
        return;
      }
      // In flow, an arrow moves it one place along its parent's axis.
      order(screen, nodes, dx + dy > 0 ? 1 : -1, false);
    };

    const order = (screen: string, nodes: ReadonlyArray<NodeId>, step: 1 | -1, toEnd: boolean) => {
      const tree = treeOf(screen);
      const parent = tree?.nodes.get(nodes[0]!)?.parent;
      if (!tree || !parent) return;
      const children = tree.nodes.get(parent)?.children ?? [];
      const indexes = nodes.map((n) => children.indexOf(n)).filter((i) => i >= 0);
      if (indexes.length === 0) return;
      const first = Math.min(...indexes);
      const last = Math.max(...indexes);
      // `index` names the place among the children as they stand: before `children[index]`.
      const index = toEnd ? (step > 0 ? children.length : 0) : step > 0 ? last + 2 : first - 1;
      if (index < 0 || index > children.length) return;
      s().edit(screen, { kind: "move", nodes, parent, index });
    };

    const addFlexLayout = async (screen: string, nodes: ReadonlyArray<NodeId>) => {
      const tree = treeOf(screen);
      const only = nodes.length === 1 ? tree?.nodes.get(nodes[0]!) : undefined;
      if (only && only.children.length > 0) {
        const [look] = await looksOf(screen, nodes);
        const flex = look?.style.display?.includes("flex");
        s().edit(screen, {
          kind: "style",
          nodes,
          set: flex
            ? { display: null, "flex-direction": null, gap: null }
            : { display: "flex", "flex-direction": "column", gap: "8px" },
        });
        return;
      }
      s().edit(screen, {
        kind: "wrap",
        nodes,
        style: { display: "flex", "flex-direction": "column", gap: "8px" },
      });
    };

    const flip = async (screen: string, nodes: ReadonlyArray<NodeId>, axis: "x" | "y") => {
      const looks = await looksOf(screen, nodes);
      s().edit(
        screen,
        looks.map((look) => {
          const [sx = "1", sy = sx] = (
            look.style.scale === "none" ? "1 1" : (look.style.scale ?? "1 1")
          ).split(/\s+/u);
          const x = axis === "x" ? -Number(sx) : Number(sx);
          const y = axis === "y" ? -Number(sy) : Number(sy);
          return {
            kind: "style" as const,
            nodes: [look.node],
            set: { scale: x === 1 && y === 1 ? null : `${x} ${y}` },
          };
        }),
      );
    };

    const align = async (screen: string, nodes: ReadonlyArray<NodeId>, code: string) => {
      const looks = await looksOf(screen, nodes);
      if (looks.length === 0) return;
      const free = looks.every((l) => l.position === "absolute" || l.position === "fixed");
      if (!free) {
        // In flow, an element aligns itself across its parent's axis.
        const value =
          code === "KeyA" || code === "KeyW"
            ? "flex-start"
            : code === "KeyD" || code === "KeyS"
              ? "flex-end"
              : "center";
        s().edit(screen, { kind: "style", nodes, set: { "align-self": value } });
        return;
      }
      const area =
        looks.length === 1
          ? (looks[0]!.parent?.box ?? looks[0]!.box)
          : unionBoxes(looks.map((l) => l.box));
      s().edit(
        screen,
        looks.map((look) => {
          const parent = look.parent?.box ?? { x: 0, y: 0 };
          let x = look.box.x;
          let y = look.box.y;
          if (code === "KeyA") x = area.x;
          if (code === "KeyD") x = area.x + area.width - look.box.width;
          if (code === "KeyH") x = area.x + (area.width - look.box.width) / 2;
          if (code === "KeyW") y = area.y;
          if (code === "KeyS") y = area.y + area.height - look.box.height;
          if (code === "KeyV") y = area.y + (area.height - look.box.height) / 2;
          return {
            kind: "style" as const,
            nodes: [look.node],
            set: { left: px(x - parent.x), top: px(y - parent.y) },
          };
        }),
      );
    };

    // ── Clipboard ────────────────────────────────────────────────────────────────────────────
    const copySelection = (event: ClipboardEvent) => {
      const picked = selectedNodes();
      const state = s();
      if (picked) {
        const text = state.files.get(picked.screen)?.text;
        const tree = treeOf(picked.screen);
        if (!text || !tree) return false;
        const html = picked.nodes.map((node) => nodeSource(text, tree, node).trim()).join("\n");
        event.clipboardData?.setData("text/html", html);
        event.clipboardData?.setData("text/plain", html);
        return true;
      }
      if (state.selection.kind === "screens") {
        const text = state.selection.screens.map((f) => state.files.get(f)?.text ?? "").join("\n");
        event.clipboardData?.setData("text/plain", text);
        return true;
      }
      return false;
    };
    const onCopy = (event: ClipboardEvent) => {
      if (isTyping(event.target)) return;
      if (copySelection(event)) event.preventDefault();
    };
    const onCut = (event: ClipboardEvent) => {
      if (isTyping(event.target) || !s().mayEdit) return;
      if (!copySelection(event)) return;
      event.preventDefault();
      const picked = selectedNodes();
      if (picked) s().edit(picked.screen, { kind: "remove", nodes: picked.nodes });
    };
    const onPaste = (event: ClipboardEvent) => {
      if (isTyping(event.target) || !s().mayEdit) return;
      const state = s();
      const target = pasteTarget(state.selection);
      if (!target) {
        s().say("Select a screen or an element to paste into.");
        return;
      }
      event.preventDefault();
      const data = event.clipboardData;
      const picture = data
        ? Array.from(data.files).find((f) => f.type.startsWith("image/"))
        : undefined;
      if (picture) {
        void s()
          .putAsset(picture)
          .then((file) => {
            s().edit(target.screen, {
              kind: "insert",
              parent: target.parent,
              index: target.index,
              html: `<img src="${file}" alt="" class="block max-w-full" />`,
            });
          })
          .catch((error: unknown) => s().say(failureWords(error, "The picture was not added.")));
        return;
      }
      const html = data?.getData("text/html") ?? "";
      const text = data?.getData("text/plain") ?? "";
      const markup =
        html.trim() !== ""
          ? cleanPastedHtml(html)
          : text.trim().startsWith("<")
            ? text
            : text.trim() === ""
              ? ""
              : `<p>${escapeText(text.trim()).replace(/\n/gu, "<br />")}</p>`;
      if (markup === "") return;
      if (
        !s().edit(target.screen, {
          kind: "insert",
          parent: target.parent,
          index: target.index,
          html: markup,
        })
      ) {
        s().say("That cannot be pasted here.");
      }
    };
    const pasteTarget = (
      selection: CanvasSelection,
    ): { screen: string; parent: NodeId; index: number } | null => {
      if (selection.kind === "nodes") {
        const tree = treeOf(selection.screen);
        const last = selection.nodes.at(-1)!;
        const node = tree?.nodes.get(last);
        if (!tree || !node) return null;
        // Into an empty container, else after the last selected.
        if (node.children.length === 0 && node.text === null && CONTAINERS.has(node.tag)) {
          return { screen: selection.screen, parent: last, index: 0 };
        }
        const parent = node.parent ?? tree.body;
        return {
          screen: selection.screen,
          parent,
          index: (tree.nodes.get(parent)?.children.indexOf(last) ?? -1) + 1,
        };
      }
      if (selection.kind === "screens" && selection.screens.length === 1) {
        const screen = selection.screens[0]!;
        const tree = treeOf(screen);
        if (!tree) return null;
        return {
          screen,
          parent: tree.body,
          index: tree.nodes.get(tree.body)?.children.length ?? 0,
        };
      }
      return null;
    };

    stage.addEventListener("pointerdown", onPointerDown);
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerup", onPointerUp);
    stage.addEventListener("pointercancel", onPointerUp);
    stage.addEventListener("wheel", onWheel, { passive: false });
    stage.addEventListener("gesturestart", stopGesture);
    stage.addEventListener("keydown", onKeyDown);
    stage.addEventListener("keyup", onKeyUp);
    stage.addEventListener("blur", onBlur);
    stage.addEventListener("copy", onCopy);
    stage.addEventListener("cut", onCut);
    stage.addEventListener("paste", onPaste);
    const onLeave = () => {
      hoverPoint = null;
      if (!gesture) s().setHover(null);
    };
    stage.addEventListener("pointerleave", onLeave);
    return () => {
      stage.removeEventListener("pointerdown", onPointerDown);
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerup", onPointerUp);
      stage.removeEventListener("pointercancel", onPointerUp);
      stage.removeEventListener("wheel", onWheel);
      stage.removeEventListener("gesturestart", stopGesture);
      stage.removeEventListener("keydown", onKeyDown);
      stage.removeEventListener("keyup", onKeyUp);
      stage.removeEventListener("blur", onBlur);
      stage.removeEventListener("copy", onCopy);
      stage.removeEventListener("cut", onCut);
      stage.removeEventListener("paste", onPaste);
      stage.removeEventListener("pointerleave", onLeave);
    };
  }, [stage, store, onAsk, onFind, onCommands]);
}

function unionBoxes(boxes: ReadonlyArray<Box>): Box {
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  return {
    x: left,
    y: top,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - left,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - top,
  };
}

/** The style a resize writes: size, and the place too when a free element grows up or left. */
function resizeStyle(
  gesture: {
    readonly start: Box;
    readonly looks: ReadonlyArray<NodeLook>;
    readonly scale: boolean;
  },
  box: Box,
): Record<string, string> {
  if (gesture.scale) {
    return { zoom: `${Math.round((box.width / gesture.start.width) * 1000) / 1000}` };
  }
  const set: Record<string, string> = { width: px(box.width), height: px(box.height) };
  const look = gesture.looks[0];
  if (look && (look.position === "absolute" || look.position === "fixed")) {
    const parent = look.parent?.box ?? { x: 0, y: 0 };
    if (box.x !== gesture.start.x) set.left = px(box.x - parent.x);
    if (box.y !== gesture.start.y) set.top = px(box.y - parent.y);
  }
  return set;
}

/** Pasted markup without a document's wrapping or the copying browser's own marks. */
function cleanPastedHtml(html: string): string {
  const body = /<body[^>]*>([\s\S]*)<\/body>/iu.exec(html)?.[1] ?? html;
  return body
    .replace(/<!--StartFragment-->|<!--EndFragment-->/gu, "")
    .replace(/<meta[^>]*>/giu, "")
    .replace(/<script[\s\S]*?<\/script>/giu, "")
    .trim();
}
