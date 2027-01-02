/**
 * Every hand on the canvas: the pointer, the trackpad, the keys and the clipboard. Pointer events
 * belong to the stage, never to a screen's frame: a press asks the frame what lies under it. Keys
 * act only while the stage has the focus, never while typing elsewhere.
 */
import { joinedDragOf, joinedEdits, joinedPreview, type JoinedDrag } from "../paint/joins";
import { isJoinedOutline, joinKindOf, joinOfPart } from "@t3tools/shared/design/joined";
import { spaceAmong, spacedEdits, spacedMoves, type SpaceAmong } from "./spaceAmong";
import { use, useEffect, useEffectEvent } from "react";

import type { Box, NodeId, Point, ScreenEdit, ScreenTree } from "@t3tools/shared/design/model";
import { applyEdit } from "@t3tools/shared/design/edit";
import { designFileKind, THEME_FILE } from "@t3tools/shared/design/format";
import { pressEdits, pressOf } from "@t3tools/shared/design/io/play";
import { partNameOf } from "@t3tools/shared/design/parts";
import { readTokens } from "@t3tools/shared/design/tokens";
import { cornerEdit, themeRadii, turnEdit } from "./handleEdits";
import {
  carrierOf,
  DEFAULT_SCREEN_WIDTH,
  holdsWords,
  nodeSource,
  readScreen,
} from "@t3tools/shared/design/tree";
import { failureWords } from "@t3tools/shared/failureWords";
import { countWords, oneOrMany } from "@t3tools/shared/listWords";

import { focusNowhere, takeKeys } from "~/lib/surfaceKeys";

import {
  chosenIn,
  NOTHING_SELECTED,
  screenBox,
  toggledAcrossPages,
  type CanvasSelection,
  type CanvasTool,
  type DesignSessionStore,
  type FileChange,
} from "../designSession";
import type { NodeLook } from "../frame/protocol";
import { COMPONENT_TYPE } from "../system/components.logic";
import { CanvasHandContext } from "./canvasHand";
import { actForKey, actIn, HELD_KEYS } from "./viewActs";
import {
  aimPictures,
  isPictureFile,
  isVideoFile,
  landingEdits,
  naturalSizeOf,
  offerIncoming,
  pictureHtml,
  pictureSize,
  readTransfer,
  putVideo,
  type IncomingPlace,
  type IncomingTransfer,
} from "./incoming";
import { PICTURES_PICKED } from "./pickPictures";
import { componentFieldOf } from "./componentField";
import { innerElement, innerLine } from "./instanceSets";
import { pressTargets } from "./presses";
import { originOf } from "./wrapPlaced";
import {
  CONTAINERS,
  laysOut,
  pageLandings,
  standsIn,
  takesIn,
  type LandingKind,
  type DropTarget,
  type LandingTarget,
} from "./landing";
import { drawMark } from "./drawMark";
import { loosePageOf, loosePagesChosen } from "./loosePages";
import { inheritedLook } from "@t3tools/shared/design/inherited";
import { NEW_TEXT } from "./newText";
import { textKeys } from "./textKeys";
import { putNote } from "./putNote";
import { pageTextFace, textLookOf } from "./textLook";
import { actById, carriedPicked, pickCarried, rememberCopies, runAct } from "./canvasActs";
import {
  copyScreens,
  newScreenAt,
  newScreenChanges,
  pasteScreens,
  readCopiedScreens,
  SCREENS_TYPE,
} from "./screenCopies";
import { copiedLook, lookArrives, LOOK_TYPE, readLook } from "./carriedLook";
import { copiedHome, HOME_TYPE, homeEdits, readHome } from "./carriedHome";
import {
  cornerPull,
  drawnCorners,
  heldToAngle,
  heldToAxis,
  boxBetween,
  contains,
  dropAmong,
  readsReversed,
  placeAmongNow,
  intersects,
  unionOf,
  isLocked,
  isWithin,
  pickNode,
  pressable,
  roomOffsets,
  resizeBox,
  turnedResize,
  ownOfSeen,
  pathBounds,
  pathData,
  readPathData,
  shapePoints,
  snapBox,
  snapResize,
  snappedRadius,
  toScreen,
  toWorld,
  turnAngle,
  type Corner,
  type HeldRadius,
  type PathPoint,
  type ResizeHandle,
  withAlso,
} from "./geometry";
import {
  canvasHears,
  closedOntoControl,
  fieldKeeps,
  holdStage,
  inRoomPopup,
  isTyping,
  keysAfterField,
  keysToOpenText,
  keyToWords,
  ofRoom,
  designRoomOf,
  popupEntered,
  settleField,
  takesKeysOnArrival,
} from "./canvasFocus";
import { holdAppSize, isPinch, keepGesture, keepPinch, wheelOwnerAt } from "./wheelOwner";
import { snapLinesOf, snapPointOf } from "./aids/aids";
import { names } from "../people/clashLines";

const withModifier = (event: KeyboardEvent) => event.metaKey || event.ctrlKey;

/** The act a pressed key means on the canvas, or null. */
const actOfKey = (event: KeyboardEvent) =>
  actForKey({
    code: event.code,
    meta: event.metaKey || event.ctrlKey,
    ctrl: event.ctrlKey,
    shift: event.shiftKey,
    alt: event.altKey,
  });

/** The room between pictures put in side by side. */
const PICTURES_APART = 16;
/** How far round a handle a finger takes it, across: a fingertip's width. */
const FINGER_REACH = 44;
/** The tools a finger works as the mouse does: it puts, draws or marks with them. */
const DRAWN_BY_FINGER: ReadonlySet<CanvasTool> = new Set([
  "rectangle",
  "ellipse",
  "polygon",
  "star",
  "frame",
  "text",
  "pen",
  "marker",
]);
/**
 * How long a finger held still opens the canvas's menu where it rests (a layer's in the list too):
 * an iPhone sends no `contextmenu` for a hold, and there is no other event to wait on.
 */
export const MENU_HOLD_MS = 600;
/** How far a press moves before it counts as a drag, in the stage's pixels. */
const DRAG_START = 3;
/**
 * What is held looks lifted, free or in a layout alike: see-through a little, drawn by a stand-in
 * in front of the whole page (`lift`).
 */
const HELD_LOOK = { opacity: "0.85" } as const;
/** How near the canvas's edge a drag takes the view along, in the stage's pixels. */
const EDGE_REACH = 32;
/**
 * How fast the view comes along at most, in the stage's pixels a millisecond: 12 a picture at
 * 60 Hz, slow enough to aim at what comes into sight.
 */
const EDGE_SPEED = 0.72;
/** How deep from where the edge begins to take the view the speed grows to its most. */
const EDGE_DEPTH = EDGE_REACH * 4;
/** The closest two fingers zoom, as far as a press of the tools goes. */
const MAX_ZOOM_TOUCH = 64;

/** How soon a second press counts as a double one. */
const DOUBLE_PRESS_MS = 400;
/**
 * Arrows pressed on this page: a press that comes a second or more after the last begins an act of
 * its own; a key's repeats while it is held, and presses quicker than that, go into it (`nudge`'s
 * `hold`), so one ⌘Z takes back a quick run of nudges whole, as in Figma. The session ends the run
 * as well at an undo, at any other change of the person's, and after the same pause (`RUN_MS`).
 */
let arrowHolds = 0;
let arrowLast = -Infinity;
const ARROWS_RUN_MS = 1000;
/** The longest a press waits behind a let-go still being written: then it goes as things stand. */
const LET_GO_TURN_MS = 5000;
const MODIFIER_KEYS: ReadonlySet<string> = new Set(["Shift", "Alt", "Meta", "Control"]);
/** The tools whose thing Enter puts in where the keys are (`enterSpot`). */
const MADE_BY_ENTER: ReadonlySet<CanvasTool> = new Set([
  "rectangle",
  "ellipse",
  "polygon",
  "star",
  "frame",
  "text",
]);
/** How close an edge snaps, in the stage's pixels. */
const SNAP = 5;

/** How far a thing is pulled across its parent's way, in the screen's pixels, before the canvas says it cannot go there. */
const PULLED_ACROSS = 24;
/** Said when what was dragged is gone, or could not be read again on the page as it is now. */
const DRAG_LOST = "What you dragged was changed meanwhile, so it stayed where it was.";
/** Said when the place it was let go over was taken away meanwhile. */
const DROP_LOST = "Where you let it go was changed meanwhile, so it stayed where it was.";

/** The path a press on it means: itself, or the only path of an svg. */
const pathOf = (tree: ScreenTree, node: NodeId): NodeId | null => {
  const found = tree.nodes.get(node);
  // A joined shape's outline is computed: its parts are what a hand changes.
  if (found?.tag === "path") return isJoinedOutline(found) ? null : node;
  if (found?.tag !== "svg" || joinKindOf(found) !== null) return null;
  const paths = found.children.filter((child) => tree.nodes.get(child)?.tag === "path");
  return paths.length === 1 ? paths[0]! : null;
};

/** A gap written as the Gap field writes it: the shorthand alone, or one axis of a grid's. */
const gapEdit = (node: NodeId, property: string, value: number): ScreenEdit => ({
  kind: "style",
  nodes: [node],
  set:
    property === "gap"
      ? // What it takes away first, as a held look lays it on (`styleEdit`).
        { "row-gap": null, "column-gap": null, gap: `${String(value)}px` }
      : { [property]: `${String(value)}px` },
});

const axisOf = (layout: NodeLook["parentLayout"]): "row" | "column" =>
  layout === "column" || layout === "flow" ? "column" : "row";

/** What Safari's gesture events say of a pinch (its `GestureEvent`, in no standard's types). */
interface GesturePinch {
  readonly scale: number;
  readonly clientX: number;
  readonly clientY: number;
}

/** The keys held with a pointer, as a drag reads them. */
interface Keys {
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

const keysOf = (event: {
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): Keys => ({
  metaKey: event.metaKey || event.ctrlKey,
  altKey: event.altKey,
  shiftKey: event.shiftKey,
});

/**
 * A drop judged among a parent's children as the frame laid them out at that moment, named in
 * the tree of then: the siblings in order (the dragged ones left out), how many come before the
 * place, the line and outline it shows. Named today when it is used (`placeAmongNow`).
 */
interface Judged {
  readonly screen: string;
  readonly tree: ScreenTree;
  readonly parent: NodeId;
  readonly siblings: ReadonlyArray<NodeId>;
  readonly at: number;
  readonly line: Box;
  readonly outline: Box;
  readonly home: boolean;
  /**
   * A box that lays nothing out where it is let go (as a drawn shape lands, `landingAt`): it goes
   * in standing free at the point it is seen, no line; `anchor`, the box stands static and is
   * made the ground its free things stand on.
   */
  readonly free: { readonly anchor: boolean } | null;
}

/**
 * What a gesture holds by name, in one place: its page, the tree its names are of, and the names
 * of the elements the hand holds (previewed and written on). Somebody's change of the page names
 * them anew, all at once (`followAcross`): the hand goes on holding the same elements, or lets go
 * quietly when one of them is gone.
 */
interface Held {
  readonly screen: string;
  tree: ScreenTree;
  nodes: ReadonlyArray<NodeId>;
}

type Gesture =
  | {
      kind: "pan";
      from: Point;
      view: { x: number; y: number };
      /** Let go where it began, it was a press on a screen of a design handed on: its page opens. */
      opens?: boolean;
    }
  | {
      kind: "press";
      from: Point;
      world: Point;
      /** What a drag from here does; `unknown` until the frame says what lies under the press. */
      then: "move" | "marquee" | "screens" | "none" | "unknown";
      screen: string | null;
      duplicate: boolean;
      /** ⇧ on a selected element: it leaves the selection if the press ends without a drag. */
      unpick?: { readonly screen: string; readonly node: NodeId };
      /**
       * A plain press on what is already selected: what lies one level in under the pointer is
       * selected if the press ends without a drag (a drag moves the selection).
       */
      goIn?: { readonly screen: string; readonly node: NodeId };
      /** A plain press on one of several pages selected: it alone, if the press ends without a drag. */
      alone?: string;
    }
  /**
   * A drag that has begun while what it needs is still asked of a frame (a frame busy drawing an
   * agent's write answers late). It keeps the newest pointer and the release, so the drag always
   * ends as the gesture it became.
   */
  | {
      kind: "waiting";
      from: Point;
      press: Extract<Gesture, { kind: "press" }> | null;
      last: { local: Point; keys: Keys } | null;
      released: { local: Point; keys: Keys } | null;
    }
  /** `nodes`: what carries each chosen element (`carrierOf`): what travels, makes room and lands. */
  | (Held & {
      kind: "move";
      from: Point;
      /** How deep in each the chosen one stands: it is chosen again there once let go. */
      depths: ReadonlyArray<number>;
      looks: ReadonlyArray<NodeLook>;
      free: boolean;
      duplicate: boolean;
      /** Its own parent: every child with its box, the dragged ones too, as they stand. */
      origin: DropTarget | null;
      slots: ReadonlyArray<{ node: NodeId; box: Box; free: boolean }>;
      /** Where it would land now; the origin until the pointer finds another parent. */
      target: DropTarget | null;
      others: ReadonlyArray<Box>;
      /** Parts of a joined shape: their outline follows them. */
      joined: JoinedDrag | null;
      /** Free, held over a layout that is not its own: the layout it joins where let go. */
      into: LandingTarget | null;
      /** Its own parent as named today: an agent's write renames it under the hand. */
      originParent: NodeId | null;
      /**
       * Where it goes, as the frame last judged it among the true boxes there (`judge`): one
       * answer for the line she sees and for the drop.
       */
      judged: Judged | null;
      /** The newest place to judge, while a judgement is on its way. */
      toJudge: { screen: string; parent: NodeId; point: Point; home: boolean } | null;
      /** The last place asked, with the tree it is named in: asked again as the page changes. */
      asked: {
        readonly ask: { screen: string; parent: NodeId; point: Point; home: boolean };
        readonly tree: ScreenTree;
      } | null;
      judging: boolean;
    })
  | (Held & {
      kind: "resize";
      from: Point;
      handle: ResizeHandle;
      start: Box;
      looks: ReadonlyArray<NodeLook>;
      scale: boolean;
      /** With K: everything inside, whose own lengths scale with it on release. */
      inside: ReadonlyArray<NodeLook>;
      /** What its edges snap to: its siblings and its parent. */
      others: ReadonlyArray<Box>;
      /** Parts of a joined shape: their outline follows them. */
      joined: JoinedDrag | null;
      /** One turned thing: its turn in degrees; `start` is then its own box, before the turn. */
      turn: number | null;
      /** A loose thing: its page takes the size as it goes (`looseFollow` on release). */
      loose: boolean;
    })
  /** A corner's handle pulled: its box's own box and turn, the theme's radii, the radius last given. */
  | {
      kind: "corner";
      from: Point;
      screen: string;
      nodes: ReadonlyArray<NodeId>;
      corner: Corner;
      start: Box;
      angle: number;
      radii: ReadonlyArray<{ readonly name: string; readonly px: number }>;
      last: { readonly radius: HeldRadius; readonly alone: boolean } | null;
    }
  /** A turning handle pulled round the thing's middle, in the screen's pixels; the turn last given. */
  | {
      kind: "turn";
      from: Point;
      screen: string;
      nodes: ReadonlyArray<NodeId>;
      middle: Point;
      /** Where the turning handle was taken, in the screen's pixels. */
      aim: Point;
      start: number;
      last: number | null;
    }
  /** Screens dragged; with ⌥ at the press, copies of them land where they are let go. */
  | { kind: "screens"; from: Point; screens: ReadonlyArray<string>; duplicate: boolean }
  | {
      kind: "marquee";
      from: Point;
      screen: string | null;
      candidates: ReadonlyArray<{ id: string; box: Box }>;
    }
  | {
      kind: "draw";
      from: Point;
      tool: CanvasTool;
      /** Drawn in a layout: where it will stand in it, in the world, once the frame has said. */
      joins: { line: Box; outline: Box } | null;
      /** Lets the page it is drawn on go back to its picture: once what is drawn is made. */
      awake: () => void;
    }
  /** One finger down: a tap selects where it lifts; a drag moves the view. */
  | {
      kind: "finger";
      from: Point;
      view: { x: number; y: number };
      moved: boolean;
      /**
       * What the finger came down on: its tap presses that. Its lift's own target is the stage,
       * which holds the finger (pointer capture), and a screen's name would never be pressed.
       */
      on: EventTarget | null;
      /** Down on what is selected or a screen's name: a drag carries that, not the view. */
      takes: EventTarget | null;
    }
  /** Two fingers: they pan and zoom the view together. */
  | {
      kind: "pinch";
      from: Point;
      start: readonly [Point, Point];
      view: { x: number; y: number; zoom: number };
    }
  /** A pen point or handle held: a new point's drag pulls its curve out. */
  | { kind: "pen"; from: Point; index: number; part: "new" | "point" | "in" | "out" }
  /** The Marker down: a line over the screens, in the world's pixels. */
  | { kind: "marker"; from: Point; points: ReadonlyArray<Point> }
  /** An element's link handle pulled: dropped on a screen it leads there, on the ground nowhere. */
  | (Held & { kind: "link"; from: Point })
  /** A selected screen's foot pulled: its height, from what it stood at. */
  | { kind: "height"; from: Point; screen: string; start: number; height: number }
  /** The gap of a selected row, column or grid pulled (`GapHandles`), from what it stood at. */
  | (Held & {
      kind: "gap";
      from: Point;
      axis: "x" | "y";
      property: string;
      start: number;
      value: number;
      /** Several placed freely, the room between them pulled (`space`): known once measured. */
      among: SpaceAmong | null;
    })
  /** Pictures picked and held: a drag puts them in its box, a press alone in the view's middle. */
  | { kind: "pictures"; from: Point; files: ReadonlyArray<File> };

/** The theme's colour a new shape fills with, the first it has; else a plain grey. */
const SHAPE_FILLS = ["line", "muted", "border", "faint"] as const;
/** The theme's colour a new frame stands on, the first it has; else plain white. */
const FRAME_GROUNDS = ["surface", "card", "paper", "ground", "background"] as const;

/**
 * What a new shape is coloured with: a design's styles reset Tailwind's own colours, so a shape
 * drawn `bg-neutral-300` would draw nothing; it takes the theme's own colours, else plain values.
 */
function shapeColours(theme: string | null): { readonly fill: string; readonly ground: string } {
  const named = new Set(
    (theme === null ? [] : readTokens(theme).tokens)
      .filter((token) => token.kind === "color" && token.name.startsWith("--color-"))
      .map((token) => token.name.slice("--color-".length)),
  );
  const fill = SHAPE_FILLS.find((name) => named.has(name));
  const ground = FRAME_GROUNDS.find((name) => named.has(name));
  return {
    fill: fill === undefined ? "bg-[#d4d4d4]" : `bg-${fill}`,
    ground: ground === undefined ? "bg-[#ffffff]" : `bg-${ground}`,
  };
}

/** A length as written into a file: whole pixels, as a designer sets them. */
const px = (value: number) => `${Math.round(value)}px`;
/** A loose text's page before its words are first drawn: about one word of body type. */
const LOOSE_TEXT_START = { width: 40, height: 24 } as const;
const escapeText = (text: string) =>
  text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");

export interface CanvasHandsOptions {
  /** ⌘K: ask the Mate about what is selected. */
  readonly onAsk?: (() => void) | undefined;
  /** ⌘F: find a layer. */
  readonly onFind?: (() => void) | undefined;
  /**
   * A design handed on: a press on a screen opens its page, and any drag moves the view; nothing
   * is selected.
   */
  readonly onOpen?: ((screen: string) => void) | undefined;
}

export function useCanvasHands(
  stage: HTMLElement | null,
  store: DesignSessionStore,
  options: CanvasHandsOptions,
) {
  // Read when a key asks for them, never a reason to build the hands again: a drag in hand would
  // be dropped with the hands it was in whenever the canvas drew anew (the host's callbacks are new
  // each time), and its release would land on hands that knew nothing of it.
  const ask = useEffectEvent(() => options.onAsk?.());
  const find = useEffectEvent(() => options.onFind?.());
  const open = useEffectEvent((screen: string) => options.onOpen?.(screen));
  const asks = options.onAsk !== undefined;
  const finds = options.onFind !== undefined;
  const opens = options.onOpen !== undefined;
  const { acts, nudge, setOpacity } = use(CanvasHandContext);
  useEffect(() => {
    if (!stage) return;
    const s = () => store.getState();
    const localOf = (event: { clientX: number; clientY: number }): Point => {
      const rect = stage.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const worldOf = (point: Point) => toWorld(s().view, point);
    /** Where a point of the world stands in the window now. */
    const clientOf = (world: Point): Point => {
      const rect = stage.getBoundingClientRect();
      const { view } = s();
      return {
        x: rect.left + view.x + world.x * view.zoom,
        y: rect.top + view.y + world.y * view.zoom,
      };
    };
    const {
      screenAt,
      inScreen,
      treeOf,
      followTrees,
      landingAt,
      describeParent,
      pageOutline,
      places: componentPlaces,
    } = pageLandings(store);
    /** The screen a link pulled from `screen` would lead to at a world point; null for none. */
    const linkTarget = (screen: string, world: Point): string | null => {
      const file = screenAt(world)?.file ?? null;
      return file !== null && file !== screen && pressTargets(s().screens).includes(file)
        ? file
        : null;
    };
    /**
     * A link let go on another screen leads there, keeping how it opens and its motion; let go on
     * the ground it leads nowhere; on its own screen or a component's card nothing changes.
     */
    const finishLink = (done: Extract<Gesture, { kind: "link" }>, world: Point) => {
      const node = treeOf(done.screen)?.nodes.get(done.nodes[0]!);
      if (!node) return;
      const target = linkTarget(done.screen, world);
      if (target === null && screenAt(world)) return;
      const before = pressOf(node.tag, node.attributes, pressTargets(s().screens));
      const edits = pressEdits(
        node,
        target === null
          ? null
          : before?.kind === "open"
            ? { ...before, screen: target }
            : { kind: "go", screen: target, motion: before?.motion ?? "none" },
      );
      if (edits.length > 0) s().edit(done.screen, edits);
    };
    const tool = () => s().heldTool ?? s().tool;
    const selectedNodes = (): { screen: string; nodes: ReadonlyArray<NodeId> } | null => {
      const selection = s().selection;
      return selection.kind === "nodes" ? selection : null;
    };

    let gesture: Gesture | null = null;
    /** The room last asked of the dragged element's frame, so a still pointer asks nothing. */
    let arrangedKey = "";
    /**
     * A drag let go into a change: what the hand showed stays (on the page, and its marks) until
     * the page that holds the change takes it away, so nothing steps back between: the room, the
     * element and the new layout come in one picture. The text before it says whether one came.
     */
    let letGoOn: { readonly screen: string; readonly text: string | undefined } | null = null;
    /** What the hand showed on the page goes back now, its siblings' room with it. */
    const giveBack = (screen: string) => {
      letGoOn = null;
      if (s().drag?.kind === "move") s().setDrag(null);
      s().preview(screen, null);
      arrangedKey = "";
      s().frame(screen)?.post({ kind: "arrange", moves: {} });
    };
    const letGo = (screen: string) => {
      arrangedKey = "";
      letGoOn = { screen, text: s().files.get(screen)?.text };
      s().preview(screen, null, true);
    };
    let pressToken = 0;
    /**
     * The last press: when, where, and what was selected before it. The second press of a double
     * one picks against that selection, so a double press goes as far as it always did, though
     * its first press has gone one level in already.
     */
    let lastPress: {
      at: number;
      x: number;
      y: number;
      world: Point;
      before: CanvasSelection;
    } | null = null;
    /** The last press on a page's name: a second one soon after on the same name renames it. */
    let lastName: { at: number; screen: string } | null = null;
    /** Where the last press on a screen fell, in the world: where a paste from elsewhere lands. */
    let pastesAt: Point | null = null;

    // ── Hover ────────────────────────────────────────────────────────────────────────────────
    let hoverPoint: { local: Point; target: EventTarget | null; meta: boolean } | null = null;
    let hoverQueued = false;
    let hoverAsking = false;
    /** Asked again while the page answered: asked once more as it has. */
    let hoverAgain = false;
    const hover = async () => {
      hoverQueued = false;
      if (hoverAsking) hoverAgain = true;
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
      if (!at || tool() === "hand" || tool() === "marker") {
        s().setHover(null);
        return;
      }
      const port = s().frame(at.file);
      const tree = treeOf(at.file);
      if (!tree) return;
      // A page that is its picture is hovered whole; resting on it wakes it (`useLiveScreens`),
      // and its elements answer once it has drawn.
      if (!port || !s().painted.has(at.file)) {
        if (s().hover?.screen !== at.file || s().hover?.node !== null)
          s().setHover({ screen: at.file, node: null, box: null });
        return;
      }
      hoverAsking = true;
      const asked = hoverPoint;
      const chain = (await port.hit(inScreen(at.file, world))) ?? [];
      hoverAsking = false;
      // The pointer went on or the page was drawn anew while it answered: asked again where it rests
      // now, never left on an older place. Off the canvas, nothing is under it.
      if (hoverPoint !== null && (hoverPoint !== asked || hoverAgain)) queueHover();
      hoverAgain = false;
      if (gesture || hoverPoint === null) return;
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
      chosen: ReadonlyArray<NodeId>,
      duplicate: boolean,
    ): Promise<Gesture | null> => {
      // An element inside an instance stands where its component puts it.
      if (chosen.some((node) => node.includes("/"))) return null;
      componentPlaces.clear();
      // A page that is its picture wakes for the act, which waits for it.
      const port = await s().wake(screen);
      const then = treeOf(screen);
      if (!port || !then || chosen.length === 0) return null;
      const carried = chosen.map((node) => carrierOf(then, node));
      let nodes: ReadonlyArray<NodeId> = [...new Set(carried.map((one) => one.carrier))];
      const depths = nodes.map(
        (carrier) => carried.find((one) => one.carrier === carrier)?.depth ?? 0,
      );
      const parentThen = then.nodes.get(nodes[0]!)?.parent ?? null;
      const asked = await port.looks([
        ...new Set([
          ...nodes,
          ...(parentThen ? (then.nodes.get(parentThen)?.children ?? []) : []),
          ...(parentThen ? [parentThen] : []),
        ]),
      ]);
      // The answer is named in today's tree (somebody may have written meanwhile): so is the drag.
      const tree = treeOf(screen);
      if (!tree) return null;
      if (tree !== then) {
        const map = followTrees(then, tree, nodes);
        const named = nodes.map((node) => map.get(node));
        if (!named.every((node) => node !== undefined)) return null;
        nodes = named as NodeId[];
      }
      const parent = tree.nodes.get(nodes[0]!)?.parent ?? null;
      const childIds = parent ? (tree.nodes.get(parent)?.children ?? []) : [];
      const byNode = new Map(asked.map((look) => [look.node, look]));
      const looks = nodes.flatMap((node) => byNode.get(node) ?? []);
      const first = looks[0];
      if (!first) return null;
      // Parts of a joined shape stand where their numbers put them: free, and copied by no ⌥.
      const joined = await joinedDragOf(s(), screen, nodes);
      const free = joined !== null || first.position === "absolute" || first.position === "fixed";
      const slots = childIds.flatMap((node) => {
        const look = byNode.get(node);
        return look
          ? [
              {
                node,
                box: look.box,
                free: look.position === "absolute" || look.position === "fixed",
              },
            ]
          : [];
      });
      const parentLook = parent ? byNode.get(parent) : undefined;
      const origin: DropTarget | null =
        parent && parentLook
          ? {
              screen,
              parent,
              box: parentLook.box,
              axis: axisOf(first.parentLayout),
              children: childIds.flatMap((node, index) => {
                const look = byNode.get(node);
                return look && !nodes.includes(node) ? [{ index, box: look.box }] : [];
              }),
              fits: true,
              tree,
            }
          : null;
      return {
        kind: "move",
        from,
        screen,
        nodes,
        depths,
        looks,
        free,
        duplicate: joined === null && duplicate,
        tree,
        origin,
        slots,
        target: origin,
        joined,
        into: null,
        originParent: origin?.parent ?? null,
        judged: null,
        toJudge: null,
        asked: null,
        judging: false,
        others: [
          ...(origin?.children.map((child) => child.box) ?? []),
          ...(first.parent ? [first.parent.box] : []),
        ],
      };
    };

    /**
     * The parent under the pointer a dragged element may go into, asked of the frame there; one
     * question at a time, the newest pointer winning. Its children's boxes come with it, once.
     */
    const targets = new Map<string, Promise<DropTarget | null>>();
    let seeking = false;
    let soughtAt: { screen: string; point: Point } | null = null;
    const seekTarget = async (move: Extract<Gesture, { kind: "move" }>) => {
      if (seeking || !soughtAt) return;
      seeking = true;
      const { screen, point } = soughtAt;
      soughtAt = null;
      try {
        const port = await s().wake(screen);
        const tree = treeOf(screen);
        if (!port || !tree) return;
        const chain = await port.hit(point);
        if (chain === null) return;
        const parent = dropParent(chain, tree, screen, move, point);
        if (move.free) {
          // A free thing joins a layout it is held over, never its own (it floats there by
          // choice), nor a box that lays nothing out (`laysOut`).
          const key = `${screen}\u0000${parent}`;
          let found = parent === move.originParent ? null : componentPlaces.get(key);
          if (found === undefined) {
            found = describeParent(screen, parent);
            componentPlaces.set(key, found);
          }
          const into = await found;
          const joins = into !== null && laysOut(into.flows, into.children.length);
          if (gesture === move) move.into = joins && screen === move.screen ? into : null;
          return;
        }
        const key = `${screen}\u0000${parent}`;
        let found = targets.get(key);
        if (!found) {
          found = describeTarget(screen, parent, move);
          targets.set(key, found);
        }
        const target = await found;
        if (gesture === move) move.target = target ?? move.origin;
      } finally {
        seeking = false;
        if (soughtAt && gesture === move) void seekTarget(move);
      }
    };

    /**
     * Where the drop goes, judged by the frame among the boxes as it lays them out at that moment
     * (never boxes measured earlier, nor where a drag's room or travel only shows them): one
     * question at a time, the newest point winning. Its answer is named in the tree of then and is
     * both the line she sees and where a release lands (`judgedNow`).
     */
    const judge = (
      move: Extract<Gesture, { kind: "move" }>,
      ask: NonNullable<Extract<Gesture, { kind: "move" }>["toJudge"]>,
    ) => {
      move.toJudge = ask;
      const tree = treeOf(ask.screen);
      move.asked = tree ? { ask, tree } : null;
      if (move.judging) return;
      move.judging = true;
      void judgeNext(move).finally(() => {
        move.judging = false;
        if (move.toJudge && gesture === move) judge(move, move.toJudge);
      });
    };
    const judgeNext = async (move: Extract<Gesture, { kind: "move" }>) => {
      const ask = move.toJudge;
      if (!ask || gesture !== move) return;
      const { screen, parent, point, home } = ask;
      move.toJudge = null;
      const port = await s().wake(screen);
      const asked = treeOf(screen);
      if (!port || !asked) return;
      const looks = await port.looks([parent, ...(asked.nodes.get(parent)?.children ?? [])], {
        laid: true,
      });
      // The answer is named in today's tree (the port names it so): judged on that.
      const tree = treeOf(screen);
      if (!tree || gesture !== move) return;
      const named =
        tree === asked ? parent : (followTrees(asked, tree, [parent]).get(parent) ?? null);
      if (named === null) return;
      const byNode = new Map(looks.map((look) => [look.node, look]));
      const own = byNode.get(named);
      if (!own) return;
      const dragged = new Set(screen === move.screen ? move.nodes : []);
      const children = tree.nodes.get(named)?.children ?? [];
      const siblings = children.flatMap((node, index) => {
        const look = byNode.get(node);
        return look && !dragged.has(node) ? [{ index, node, box: look.box }] : [];
      });
      const display = own.style.display ?? "";
      const direction = own.style["flex-direction"] ?? "";
      const axis =
        (display.includes("flex") && !direction.startsWith("column")) || display.includes("grid")
          ? "row"
          : "column";
      const laid = children.flatMap((node) => {
        const look = byNode.get(node);
        return look ? [{ box: look.box }] : [];
      });
      const place = dropAmong(siblings, axis, point, own.box, readsReversed(laid, axis));
      // Into another box that lays nothing out (`laysOut`, as a drawn or pasted thing lands):
      // free, where it is seen.
      const flowing = siblings.filter(
        (one) => !/^(?:absolute|fixed)$/u.test(byNode.get(one.node)?.position ?? ""),
      );
      const free =
        !home && screen === move.screen && !laysOut(/flex|grid/u.test(display), flowing.length)
          ? { anchor: own.position === "static" && named !== tree.body }
          : null;
      move.judged = {
        screen,
        tree,
        parent: named,
        siblings: siblings.map((one) => one.node),
        at: free ? siblings.length : siblings.filter((one) => one.index < place.index).length,
        line: place.line,
        outline: own.box,
        home,
        free,
      };
      showJudged(move);
    };

    /** The drop the frame last judged, named in today's tree; null where its parent is gone. */
    const judgedNow = (move: Extract<Gesture, { kind: "move" }>) => {
      const judged = move.judged;
      if (!judged) return null;
      const now = treeOf(judged.screen);
      if (!now) return null;
      const map =
        now === judged.tree
          ? null
          : followTrees(judged.tree, now, [judged.parent, ...judged.siblings]);
      const parent = map ? (map.get(judged.parent) ?? null) : judged.parent;
      const siblings = judged.siblings.map((node) => (map ? (map.get(node) ?? null) : node));
      const index = placeAmongNow(
        siblings,
        judged.at,
        parent === null ? null : (now.nodes.get(parent)?.children ?? []),
      );
      return parent === null || index === null
        ? null
        : { judged, screen: judged.screen, parent, index };
    };

    /** The drag as the canvas draws it, with the drop the frame last judged. */
    const showJudged = (move: Extract<Gesture, { kind: "move" }>) => {
      const drag = s().drag;
      if (gesture !== move || drag?.kind !== "move") return;
      const now = judgedNow(move);
      s().setDrag({
        ...drag,
        drop: now && {
          screen: now.screen,
          parent: now.parent,
          index: now.index,
          // Among its own siblings the room they make shows where it goes; a copy's line does,
          // as the thing itself stays.
          line: (now.judged.home && !move.duplicate) || now.judged.free ? null : now.judged.line,
          outline: now.judged.home && !move.duplicate ? null : now.judged.outline,
        },
      });
      arrangeRoom(move, now);
    };

    /** Its siblings make room where it would drop, or close up once it leaves them. */
    const arrangeRoom = (
      move: Extract<Gesture, { kind: "move" }>,
      now: ReturnType<typeof judgedNow>,
    ) => {
      if (!move.origin) return;
      const moves = roomOffsets(
        move.slots,
        move.duplicate ? new Set() : new Set(move.nodes),
        now?.judged.home && !move.duplicate ? now.index : null,
        move.origin.axis,
      );
      const key = JSON.stringify(moves);
      if (key === arrangedKey) return;
      arrangedKey = key;
      s().frame(move.screen)?.post({ kind: "arrange", moves });
    };

    /**
     * Which element under the pointer takes the drop: the innermost that can hold others and is
     * not the dragged one or inside it, nor a component's drawing. Inside its parent's box it
     * stays among its siblings, as in Figma: it leaves the parent only when the pointer leaves
     * its box. In a parent that lays nothing out (a page's sections) it goes into a sibling only
     * well inside one.
     */
    const dropParent = (
      chain: ReadonlyArray<{ node: NodeId; box: Box }>,
      tree: ScreenTree,
      screen: string,
      move: Extract<Gesture, { kind: "move" }>,
      point: Point,
    ): NodeId => {
      const own = screen === move.screen;
      if (
        own &&
        !move.free &&
        move.originParent !== null &&
        chain.some((entry) => entry.node === move.originParent)
      ) {
        const sibling = chain.find((entry) => {
          const node = tree.nodes.get(entry.node);
          return node?.parent === move.originParent && !move.nodes.includes(entry.node);
        });
        if (!sibling || move.looks[0]?.parentLayout !== "flow") return move.originParent;
        // Never into a box that only stands round its one thing (a list's row round its link),
        // which would then hold two.
        const node = tree.nodes.get(sibling.node);
        const roundOne = node?.layer.folded === "wrapper" && node.children.length === 1;
        const inset = { x: sibling.box.width * 0.25, y: sibling.box.height * 0.25 };
        const deep =
          point.x > sibling.box.x + inset.x &&
          point.x < sibling.box.x + sibling.box.width - inset.x &&
          point.y > sibling.box.y + inset.y &&
          point.y < sibling.box.y + sibling.box.height - inset.y;
        if (roundOne || !deep) return move.originParent;
      }
      for (const entry of chain.toReversed()) {
        const node = tree.nodes.get(entry.node);
        if (!node || !CONTAINERS.has(node.tag) || node.typable) continue;
        if (own && move.nodes.some((dragged) => isWithin(tree, entry.node, dragged))) continue;
        if (isLocked(tree, entry.node)) continue;
        return entry.node;
      }
      return tree.body;
    };

    /** A parent's box, layout and children, and whether the engine lets the dragged go in. */
    const describeTarget = async (
      screen: string,
      parent: NodeId,
      move: Extract<Gesture, { kind: "move" }>,
    ): Promise<DropTarget | null> => {
      if (move.origin && screen === move.screen && parent === move.originParent) {
        return { ...move.origin, parent, tree: treeOf(screen) ?? move.origin.tree };
      }
      const port = await s().wake(screen);
      const tree = treeOf(screen);
      const text = s().files.get(screen)?.text;
      const theme = s().files.get("theme.css")?.text ?? null;
      if (!port || !tree || text === undefined) return null;
      const childIds = tree.nodes.get(parent)?.children ?? [];
      // The parent's whole look; of its children only their boxes (`landing.ts`'s the same).
      const [[own], looks] = await Promise.all([
        port.looks([parent]),
        childIds.length === 0 ? [] : port.looks(childIds, { brief: true }),
      ]);
      const byNode = new Map(looks.map((look) => [look.node, look]));
      if (own?.node !== parent) return null;
      // The engine answers null for what HTML itself would undo there (a list into a paragraph).
      const fits =
        screen === move.screen
          ? applyEdit(text, { kind: "move", nodes: move.nodes, parent, index: 0 }, theme) !== null
          : applyEdit(
              text,
              { kind: "insert", parent, index: 0, html: sourceOf(move.screen, move.nodes) },
              theme,
            ) !== null;
      const display = own.style.display ?? "";
      const direction = own.style["flex-direction"] ?? "";
      return {
        screen,
        parent,
        box: own.box,
        axis:
          display.includes("flex") && !direction.startsWith("column")
            ? "row"
            : display.includes("grid")
              ? "row"
              : "column",
        children: childIds.flatMap((node, index) => {
          const look = byNode.get(node);
          return look && !(screen === move.screen && move.nodes.includes(node))
            ? [{ index, box: look.box }]
            : [];
        }),
        fits,
        tree,
      };
    };

    const sourceOf = (screen: string, nodes: ReadonlyArray<NodeId>) => {
      const text = s().files.get(screen)?.text ?? "";
      const tree = treeOf(screen);
      return tree ? nodes.map((node) => nodeSource(text, tree, node).trim()).join("\n") : "";
    };

    const startMarquee = async (from: Point, screen: string | null): Promise<Gesture | null> => {
      if (!screen) {
        const state = s();
        return {
          kind: "marquee",
          from,
          screen: null,
          candidates: state.screens.flatMap((file) => {
            const box = screenBox(state, file);
            return box ? [{ id: file, box }] : [];
          }),
        };
      }
      const tree = treeOf(screen);
      const port = await s().wake(screen);
      const at = screenBox(s(), screen);
      if (!tree || !port || !at) return null;
      const top = tree.nodes.get(tree.body)?.children ?? [];
      const looks = await port.looks(top);
      return {
        kind: "marquee",
        from,
        screen,
        candidates: looks.map((look) => ({
          id: look.node,
          box: { ...look.box, x: look.box.x + at.x, y: look.box.y + at.y },
        })),
      };
    };

    /**
     * A waiting drag takes up the gesture it became: the newest pointer is applied, and a release
     * that came meanwhile ends it there. Another press since has the hand: nothing happens.
     */
    const resume = (waiting: Extract<Gesture, { kind: "waiting" }>, built: Gesture | null) => {
      if (gesture !== waiting) return;
      gesture = built;
      if (built) {
        if (waiting.last) moveTo(waiting.last.local, waiting.last.keys);
        if (waiting.released) release(waiting.released.local, waiting.released.keys);
      }
      endLetGo();
    };

    /** What a drag from a press becomes, once it is known. */
    const startFor = async (
      press: Extract<Gesture, { kind: "press" }>,
      waiting: Extract<Gesture, { kind: "waiting" }>,
    ) => {
      let built: Gesture | null = null;
      if (press.then === "move") {
        // What the frame said was of a page changed meanwhile (somebody's change, an answer that
        // came too late): asked once more on today's page, the drag goes on and lands where she
        // let go. Only what is gone, or cannot be read again, ends it, and that is said.
        const start = async (): Promise<Gesture | null> => {
          const picked = selectedNodes();
          // Loose things are pulled as their pages are: whole, never cut away (⌥: copies).
          const loose = loosePagesChosen(s());
          if (loose !== null)
            return {
              kind: "screens",
              from: press.from,
              screens: loose,
              duplicate: press.duplicate,
            };
          return picked
            ? startMove(press.from, picked.screen, picked.nodes, press.duplicate)
            : null;
        };
        built = await start();
        if (built === null && gesture === waiting) built = await start();
        // An element inside a component's use stands where its component puts it: no drag, as ever.
        const inside = selectedNodes()?.nodes.some((node) => node.includes("/")) ?? false;
        if (built === null && gesture === waiting && waiting.released !== null && !inside)
          s().say(DRAG_LOST);
      } else if (press.then === "marquee") {
        built = await startMarquee(press.from, press.screen);
      } else if (press.then === "screens") {
        const selection = s().selection;
        if (selection.kind === "screens") {
          built = {
            kind: "screens",
            from: press.from,
            screens: selection.screens,
            duplicate: press.duplicate,
          };
        }
      }
      resume(waiting, built);
    };

    /** The frame said what lies under a press: a drag already waiting on it starts now. */
    const settlePress = (
      press: Extract<Gesture, { kind: "press" }>,
      then: Extract<Gesture, { kind: "press" }>["then"],
      duplicate: boolean,
      unpick?: Extract<Gesture, { kind: "press" }>["unpick"],
      goIn?: Extract<Gesture, { kind: "press" }>["goIn"],
    ) => {
      const settled = {
        ...press,
        then,
        duplicate,
        ...(unpick ? { unpick } : {}),
        ...(goIn ? { goIn } : {}),
      };
      if (gesture === press) gesture = settled;
      else if (gesture?.kind === "waiting" && gesture.press === press) {
        // Let go before the page answered, never pulled: it ends now as the press it was.
        if (gesture.released !== null && gesture.last === null) {
          const { local, keys } = gesture.released;
          gesture = settled;
          release(local, keys);
        } else void startFor(settled, gesture);
      }
    };
    /** A press answered by an act of its own (a path's points, a crop, words written): it ends. */
    const endPress = (press: Extract<Gesture, { kind: "press" }>) => {
      if (gesture === press || (gesture?.kind === "waiting" && gesture.press === press))
        gesture = null;
    };

    /**
     * A press on the canvas, its ground or its furniture (a screen's name, a hand's mark), takes
     * the keys: whatever around it hands them back elsewhere on a press of no control of its own
     * (the composer does), the canvas takes them again once the press has ended; a field of the
     * canvas that took them keeps them.
     */
    const keepKeys = () => {
      requestAnimationFrame(() => {
        const active = document.activeElement;
        // A list the press opened (its popup stands outside the stage) keeps them too.
        if (active && (stage.contains(active) || ofRoom(designRoomOf(stage), active))) return;
        stage.focus({ preventScroll: true });
      });
    };

    // ── Pointer ──────────────────────────────────────────────────────────────────────────────
    /** The selected component instances of a screen, whose empty places stand shown. */
    const selectedInstances = (screen: string): ReadonlyArray<NodeId> => {
      const selection = s().selection;
      if (selection.kind !== "nodes" || selection.screen !== screen) return [];
      const tree = treeOf(screen);
      return selection.nodes.filter((node) => tree?.nodes.get(node)?.tag.startsWith("x-"));
    };
    /**
     * Somebody's change of the page while a hand holds something on it names what is held anew,
     * all at once, by ids (`followTrees`): the hand goes on holding the same elements, and what
     * else the gesture reads by name (a move's parent and slots, what a resize scales with it)
     * follows by the same map. `gone`: one of the held is no longer there; `lost`: a joined
     * shape's part, whose shape is read from the page it was pressed on.
     */
    const followAcross = (held: Gesture & Held): "same" | "renamed" | "gone" | "lost" => {
      const now = treeOf(held.screen);
      if (!now || now === held.tree) return "same";
      const move = held.kind === "move" ? held : null;
      const resize = held.kind === "resize" ? held : null;
      const among = held.kind === "gap" ? held.among : null;
      const map = followTrees(held.tree, now, [
        ...held.nodes,
        ...(move?.slots.map((slot) => slot.node) ?? []),
        ...(move?.originParent ? [move.originParent] : []),
        ...(resize?.inside.map((look) => look.node) ?? []),
        ...(among?.items.map((item) => item.node) ?? []),
      ]);
      const nodes = held.nodes.map((node) => map.get(node));
      if (!nodes.every((node) => node !== undefined)) return "gone";
      if ((move ?? resize)?.joined) return "lost";
      held.nodes = nodes as NodeId[];
      held.tree = now;
      const renamed = <T extends { readonly node: NodeId }>(list: ReadonlyArray<T>) =>
        list.flatMap((each) => {
          const node = map.get(each.node);
          return node === undefined ? [] : [{ ...each, node }];
        });
      if (move) {
        move.originParent =
          move.originParent === null ? null : (map.get(move.originParent) ?? null);
        move.slots = renamed(move.slots);
        move.looks = renamed(move.looks);
        // What was asked of the page before names elements of then: asked again of today's.
        targets.clear();
      }
      if (resize) {
        resize.looks = renamed(resize.looks);
        resize.inside = renamed(resize.inside);
      }
      if (held.kind === "gap" && held.among)
        held.among = { ...held.among, items: renamed(held.among.items) };
      return "renamed";
    };
    /**
     * The gesture under way ends and gives back what it showed: nothing written, what is carried
     * where it was, a pulled value as it stood (Escape midway, a held thing gone meanwhile).
     */
    const endGesture = () => {
      const held = gesture;
      gesture = null;
      if (!held) return;
      if (
        held.kind === "move" ||
        held.kind === "resize" ||
        held.kind === "gap" ||
        held.kind === "corner" ||
        held.kind === "turn"
      )
        s().preview(held.screen, null);
      if (held.kind === "move" || (held.kind === "gap" && held.property === "space")) {
        arrangedKey = "";
        s().frame(held.screen)?.post({ kind: "arrange", moves: {} });
      }
      // A page's height pulled goes back to the height it had.
      if (held.kind === "height") s().previewHeight(held.screen, held.start, false);
      s().setDrag(null);
    };
    /** Whether a gesture holds elements by name (`Held`). */
    const holds = (one: Gesture | null): one is Gesture & Held =>
      one !== null && "tree" in one && "nodes" in one;
    /** Said when what a hand holds is deleted by somebody else meanwhile: by them, where known. */
    const heldGone = (screen: string) => {
      const who = s().files.get(screen)?.who ?? [];
      return who.length > 0
        ? `${names(who)} deleted what you were holding: nothing of yours was written.`
        : "What you were holding was deleted meanwhile: nothing of yours was written.";
    };
    /**
     * What the gesture under way holds, followed onto the page as it stands (`followAcross`);
     * one gone ends it quietly, nothing written, and says so. Asked on every change of the
     * files, and before a move or a release reads it (a change may come between).
     */
    const stillHeld = (): "same" | "renamed" | "ended" => {
      if (!holds(gesture)) return "same";
      const followed = followAcross(gesture);
      if (followed === "same" || followed === "renamed") return followed;
      const { screen } = gesture;
      endGesture();
      s().say(followed === "gone" ? heldGone(screen) : DRAG_LOST);
      return "ended";
    };
    /** The pointer's last place and keys in a gesture: a held thing named anew is shown there again. */
    let lastHand: { local: Point; keys: Keys } | null = null;
    /**
     * A let-go still being done (a drag waiting on its frame, a drop being written) is an act of
     * its own: a press after it goes in its turn (`inTurn`), on what the let-go did. Its end.
     */
    let letGoEnds: (() => void) | null = null;
    const handFree = () =>
      gesture?.kind !== "waiting" && (s().drag === null || s().drag?.kind === "pen");
    const endLetGo = () => {
      if (letGoEnds === null || !handFree()) return;
      const ends = letGoEnds;
      letGoEnds = null;
      ends();
    };
    const letGoInTurn = () => {
      if (handFree() || letGoEnds !== null) return;
      s().inTurn(
        () =>
          new Promise<void>((done) => {
            const timer = setTimeout(() => {
              letGoEnds = null;
              done();
            }, LET_GO_TURN_MS);
            letGoEnds = () => {
              clearTimeout(timer);
              done();
            };
            endLetGo();
          }),
      );
    };
    const unLetGo = store.subscribe(endLetGo);
    const shownFor = new Map<string, string>();
    const unshowPlaces = store.subscribe((state, previous) => {
      // The view moved under a gesture (a pinch, the wheel, Space held): its start stays on the
      // point of the page it was pressed on, so what is dragged, drawn or chosen keeps to the
      // pointer. A gesture that moves the view itself keeps its own start.
      if (
        state.view !== previous.view &&
        gesture !== null &&
        gesture.kind !== "pan" &&
        gesture.kind !== "finger" &&
        gesture.kind !== "pinch"
      )
        gesture.from = toScreen(state.view, toWorld(previous.view, gesture.from));
      // What a hand holds is named anew at once, so its preview and outline stay on it; one gone
      // ends the gesture quietly, nothing written, and says who took it.
      const followed = state.files !== previous.files ? stillHeld() : "same";
      if (followed === "renamed" && gesture?.kind !== "move" && lastHand) {
        moveTo(lastHand.local, lastHand.keys);
      }
      // A move is judged again on the page as it stands now, the pointer resting or not.
      if (followed === "renamed" && gesture?.kind === "move") {
        const drag = state.drag;
        if (drag?.kind === "move") state.setDrag({ ...drag, nodes: gesture.nodes });
        const last = gesture.asked;
        const now = last ? treeOf(last.ask.screen) : null;
        const parent =
          last && now
            ? now === last.tree
              ? last.ask.parent
              : followTrees(last.tree, now, [last.ask.parent]).get(last.ask.parent)
            : undefined;
        if (last && parent !== undefined) judge(gesture, { ...last.ask, parent });
        showJudged(gesture);
      }
      // A page that wakes, or the page under the pointer drawn anew (an agent's write), is asked
      // where the pointer rests: what lies there may have changed while the pointer stood still.
      const pointed = state.hover?.screen;
      if (
        hoverPoint &&
        !gesture &&
        state.painted === previous.painted &&
        pointed !== undefined &&
        state.drawn.get(pointed) !== previous.drawn.get(pointed)
      )
        queueHover();
      // A page that wakes has drawn hover where the pointer rests, and is told its places.
      if (state.painted !== previous.painted) {
        if (hoverPoint && !gesture) queueHover();
        if (placesShown)
          for (const screen of state.painted)
            if (!previous.painted.has(screen))
              state
                .frame(screen)
                ?.post({ kind: "places", all: true, nodes: selectedInstances(screen) });
      }
      if (
        state.selection === previous.selection &&
        state.files === previous.files &&
        state.painted === previous.painted
      )
        return;
      for (const screen of new Set([...shownFor.keys(), ...state.screens])) {
        const nodes = selectedInstances(screen);
        const key = nodes.join(",");
        if ((shownFor.get(screen) ?? "") === key) continue;
        const port = state.frame(screen);
        if (!port) continue;
        port.post({ kind: "places", all: placesShown, nodes });
        if (key === "") shownFor.delete(screen);
        else shownFor.set(screen, key);
      }
    });

    // ── Fingers ──────────────────────────────────────────────────────────────────────────────
    // Under a finger the canvas is looked at and pointed at: one finger moves the view and a tap
    // selects, as a press would, where it lifts; two fingers pan and zoom; nothing is drawn.
    const fingers = new Map<number, Point>();
    const fingerDown = (event: PointerEvent) => {
      const local = localOf(event);
      fingers.set(event.pointerId, local);
      try {
        stage.setPointerCapture(event.pointerId);
      } catch {
        // A finger already lifted holds no capture.
      }
      const view = s().view;
      if (fingers.size === 2) {
        clearTimeout(holdTimer);
        mouseFinger = null;
        // A second finger takes over: what the first began goes.
        if (gesture?.kind === "move") {
          s().preview(gesture.screen, null);
          s().frame(gesture.screen)?.post({ kind: "arrange", moves: {} });
        }
        s().setDrag(null);
        const [a, b] = [...fingers.values()] as [Point, Point];
        gesture = { kind: "pinch", from: local, start: [a, b], view: { ...view } };
        return;
      }
      if (fingers.size === 1) {
        // A handle within a finger's reach takes it at once: a corner follows the finger. Inside
        // what is selected the finger means the thing itself (a line of words is lower than a
        // finger's reach, and two taps on it write in it): there only a handle it lands on counts.
        const onHandle = (event.target as Element).closest("[data-handle]") !== null;
        const handle = onHandle || !fingerTakes(event, local) ? handleNear(local) : null;
        // The link's dot stands a hair past the right edge's middle: a finger within its reach
        // draws a link, never stretches the box. The edge stretches anywhere else along it; only a
        // corner nearer than the dot is the corner's.
        const link = linkNear(local);
        const corner = handle !== null && (handle.getAttribute("data-handle") ?? "").length === 2;
        if (link && (!corner || link.away <= awayFrom(handle, local))) {
          mouseFinger = event.pointerId;
          pressDown(asMouse({ pointerId: event.pointerId, target: link.element }, local));
          return;
        }
        if (handle) {
          mouseFinger = event.pointerId;
          pressDown(asMouse({ pointerId: event.pointerId, target: handle }, local));
          return;
        }
        // A tool in hand puts its thing where the finger lands, at its own size, or the size
        // the finger drags out: the finger is the mouse. Two fingers still move the view.
        if (DRAWN_BY_FINGER.has(tool())) {
          mouseFinger = event.pointerId;
          pressDown(asMouse(event, local));
          return;
        }
        const held: Extract<Gesture, { kind: "finger" }> = {
          kind: "finger",
          from: local,
          view: { x: view.x, y: view.y },
          moved: false,
          // A second press taken from a card (`secondPressOver`) is the canvas's own.
          on: (event.target as Element).closest("[data-canvas-chrome]") ? stage : event.target,
          takes: tool() !== "hand" && fingerTakes(event, local) ? event.target : null,
        };
        gesture = held;
        clearTimeout(holdTimer);
        const rect = stage.getBoundingClientRect();
        const target = event.target;
        holdTimer = setTimeout(() => {
          if (gesture !== held || held.moved || fingers.size !== 1) return;
          gesture = null;
          liftTaken = true;
          openMenuAt({ target, clientX: rect.left + local.x, clientY: rect.top + local.y });
        }, MENU_HOLD_MS);
      }
    };
    /** How far a finger is from an element's box. */
    const awayFrom = (element: Element, local: Point) => {
      const rect = stage.getBoundingClientRect();
      const x = rect.left + local.x;
      const y = rect.top + local.y;
      const box = element.getBoundingClientRect();
      return Math.hypot(
        Math.max(box.left - x, 0, x - box.right),
        Math.max(box.top - y, 0, y - box.bottom),
      );
    };
    /** The link's dot, if a finger lands within its reach. */
    const linkNear = (local: Point) => {
      const element = stage.querySelector("[data-link-handle]");
      if (!element) return null;
      const away = awayFrom(element, local);
      return away <= FINGER_REACH / 2 ? { element, away } : null;
    };
    /** The selection's handle nearest a finger, within its reach (44 px across), if one is. */
    const handleNear = (local: Point): Element | null => {
      const rect = stage.getBoundingClientRect();
      const x = rect.left + local.x;
      const y = rect.top + local.y;
      let near: { element: Element; away: number } | null = null;
      for (const element of stage.querySelectorAll("[data-handle]")) {
        const box = element.getBoundingClientRect();
        const away = Math.hypot(
          Math.max(box.left - x, 0, x - box.right),
          Math.max(box.top - y, 0, y - box.bottom),
        );
        // A corner before an edge, when both are as near.
        const corner = (element.getAttribute("data-handle") ?? "").length === 2;
        const weighed = corner ? away - 1 : away;
        if (away <= FINGER_REACH / 2 && (near === null || weighed < near.away)) {
          near = { element, away: weighed };
        }
      }
      return near?.element ?? null;
    };
    const fingerMove = (event: PointerEvent) => {
      if (!fingers.has(event.pointerId)) return;
      const local = localOf(event);
      fingers.set(event.pointerId, local);
      if (mouseFinger === event.pointerId) {
        moveTo(local, keysOf(asMouse(event, local)));
        return;
      }
      if (gesture?.kind === "finger") {
        if (
          !gesture.moved &&
          Math.hypot(local.x - gesture.from.x, local.y - gesture.from.y) < DRAG_START * 2
        ) {
          return;
        }
        // Down on what is selected the finger carries it, as the mouse does; anywhere else it
        // moves the view.
        const takes = gesture.takes;
        if (!gesture.moved && takes) {
          const from = gesture.from;
          gesture = null;
          clearTimeout(holdTimer);
          mouseFinger = event.pointerId;
          pressDown(asMouse({ pointerId: event.pointerId, target: takes }, from));
          moveTo(local, keysOf(asMouse(event, local)));
          return;
        }
        gesture.moved = true;
        clearTimeout(holdTimer);
        s().setView({
          ...s().view,
          x: gesture.view.x + local.x - gesture.from.x,
          y: gesture.view.y + local.y - gesture.from.y,
        });
        return;
      }
      if (gesture?.kind === "pinch" && fingers.size === 2) {
        const [a, b] = [...fingers.values()] as [Point, Point];
        const [a0, b0] = gesture.start;
        const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const middle0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
        const spread = Math.hypot(a.x - b.x, a.y - b.y);
        const spread0 = Math.max(1, Math.hypot(a0.x - b0.x, a0.y - b0.y));
        const zoom = Math.min(
          MAX_ZOOM_TOUCH,
          Math.max(0.02, gesture.view.zoom * (spread / spread0)),
        );
        const k = zoom / gesture.view.zoom;
        // The world point under the fingers' middle stays under it as they move and spread.
        s().setView({
          zoom,
          x: middle.x - (middle0.x - gesture.view.x) * k,
          y: middle.y - (middle0.y - gesture.view.y) * k,
        });
      }
    };
    const fingerUp = (event: PointerEvent) => {
      if (!fingers.has(event.pointerId)) return;
      clearTimeout(holdTimer);
      const local = localOf(event);
      fingers.delete(event.pointerId);
      if (mouseFinger === event.pointerId) {
        mouseFinger = null;
        lift(local, keysOf(asMouse(event, local)));
        return;
      }
      const done = gesture;
      if (done?.kind === "pinch") {
        // The finger left holds nothing: the view stays as the two left it.
        gesture = null;
        return;
      }
      gesture = null;
      if (done?.kind !== "finger" || done.moved) return;
      tap({ pointerId: event.pointerId, target: done.on }, local);
    };
    /** A tap is a press and its release at once, with no keys held. */
    const tap = (
      event: { readonly pointerId: number; readonly target: EventTarget | null },
      local: Point,
    ) => {
      const pressed = asMouse(event, local);
      pressDown(pressed);
      onPointerUp(pressed);
    };
    /** A finger's event as the mouse's, with no keys held, for the gestures a mouse makes. */
    const asMouse = (
      event: { readonly pointerId: number; readonly target: EventTarget | null },
      local: Point,
    ) => {
      const rect = stage.getBoundingClientRect();
      return {
        button: 0,
        pointerId: event.pointerId,
        pointerType: "mouse",
        target: event.target,
        clientX: rect.left + local.x,
        clientY: rect.top + local.y,
        metaKey: false,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
      } as unknown as PointerEvent;
    };
    /**
     * Whether a finger takes what it lands on rather than the view: what is selected, or a screen's
     * name. Then it presses, drags and lets go as the mouse does; anywhere else it pans.
     */
    const fingerTakes = (event: PointerEvent, local: Point) => {
      if ((event.target as Element).closest("[data-screen-title]")) return true;
      const world = worldOf(local);
      const state = s();
      const within = (box: Box) =>
        world.x >= box.x &&
        world.x <= box.x + box.width &&
        world.y >= box.y &&
        world.y <= box.y + box.height;
      const { selection } = state;
      if (selection.kind === "screens") {
        return selection.screens.some((screen) => {
          const box = screenBox(state, screen);
          return box !== null && within(box);
        });
      }
      if (selection.kind !== "nodes") return false;
      const place = screenBox(state, selection.screen);
      const boxes = state.boxes.get(selection.screen) ?? {};
      return (
        place !== null &&
        selection.nodes.some((node) => {
          const box = boxes[node];
          return box !== undefined && within({ ...box, x: box.x + place.x, y: box.y + place.y });
        })
      );
    };
    /** The finger that works as the mouse now, if one does. */
    let mouseFinger: number | null = null;
    /** A finger held still: its menu opens when the hold is long enough (`MENU_HOLD_MS`). */
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    /**
     * The touch now down, or just lifted, is the canvas's whole: its lift is no tap of what lies
     * under it. A held finger's (the menu it opened stays; the system's own `contextmenu` after it
     * is the same one), and a double tap's second press on what its first one brought.
     */
    let liftTaken = false;
    /**
     * A second press of a double one, landing on what its first press brought over the canvas (the
     * sheet or the properties it opened, the tools riding up on the sheet): it is the canvas's, as
     * the first one was, and writes in the words that one hit.
     */
    const secondPressOver = (event: PointerEvent) => {
      if (lastPress === null || performance.now() - lastPress.at >= DOUBLE_PRESS_MS) return false;
      const local = localOf(event);
      return Math.hypot(local.x - lastPress.x, local.y - lastPress.y) < DRAG_START * 2;
    };

    /**
     * A press under Move on what only says something (a Mate's plate): a press alone is the
     * plate's (it follows that Mate); once it moves it is the canvas's, from where it began, as if
     * the plate were not there (`sayingLayers`).
     */
    let saysPress: PointerEvent | null = null;
    const onPointerDown = (event: PointerEvent) => {
      saysPress = null;
      if (
        event.pointerType === "mouse" &&
        event.button === 0 &&
        (event.target as Element).closest("[data-says]") &&
        !secondPressOver(event)
      ) {
        saysPress = event;
        return;
      }
      pressDown(event);
    };
    const pressDown = (event: PointerEvent, past: "chrome" | null = null) => {
      if (past === null && (event.target as Element).closest("[data-canvas-chrome]")) {
        if (!secondPressOver(event)) return;
        // Nothing of the card under it presses, takes the focus or opens its list.
        event.stopPropagation();
        event.preventDefault();
        if (event.pointerType === "touch") liftTaken = true;
      }
      // A press on the canvas is the person taking the view: from now on it stays put. An open
      // note folds to its mark, but for a drawing's under the Marker: the next line is more of it.
      s().holdView();
      if (tool() !== "marker") s().setOpenNote(null);
      if (event.pointerType === "touch") {
        fingerDown(event);
        return;
      }
      if (event.button !== 0 && event.button !== 1) return;
      // Pictures held after picking: this press puts them in, into the box it drags or the middle.
      if (heldPictures && event.button === 0) {
        try {
          stage.setPointerCapture(event.pointerId);
        } catch {
          // Nothing to hold.
        }
        gesture = { kind: "pictures", from: localOf(event), files: heldPictures };
        heldPictures = null;
        return;
      }
      // A press that only gives the canvas the keys back changes nothing that is selected.
      const hadKeys = document.activeElement === stage;
      const state = s();
      // The open text ends first: the keys the press gives the canvas are then its own.
      if (state.editingText) {
        s().setEditingText(null);
      }
      stage.focus({ preventScroll: true });
      const local = localOf(event);
      const world = worldOf(local);
      const token = ++pressToken;
      try {
        stage.setPointerCapture(event.pointerId);
      } catch {
        // A tap's press comes after its finger lifted: there is nothing to hold.
      }
      if (event.button === 0 && (state.drag?.kind === "pen" || tool() === "pen")) {
        penDown(local, world, event.shiftKey);
        return;
      }
      if (event.button === 0 && tool() === "marker" && state.mayEdit) {
        gesture = { kind: "marker", from: local, points: [world] };
        s().setDrag({ kind: "marker", points: [world] });
        return;
      }
      if (event.button === 1 || tool() === "hand" || opens) {
        gesture = {
          kind: "pan",
          from: local,
          view: { x: state.view.x, y: state.view.y },
          opens: opens && event.button === 0,
        };
        return;
      }
      if (tool() === "zoom") {
        s().zoomAt(local, event.altKey ? 0.5 : 2);
        return;
      }
      const picked = selectedNodes();
      if (
        (event.target as Element).closest("[data-link-handle]") &&
        picked?.nodes.length === 1 &&
        state.mayEdit &&
        tool() === "move"
      ) {
        const node = picked.nodes[0]!;
        gesture = {
          kind: "link",
          from: local,
          screen: picked.screen,
          tree: treeOf(picked.screen)!,
          nodes: [node],
        };
        s().setDrag({ kind: "link", screen: picked.screen, node, to: world, over: null });
        return;
      }
      // A gap between the children of the selected row, column or grid: pulled, as in Figma (1.41).
      // Between several placed freely, the room between them all (1.17).
      const gap = (event.target as Element).closest<HTMLElement>("[data-gap]");
      const space = gap?.dataset.gapProperty === "space";
      if (
        gap &&
        picked &&
        (space || picked.nodes.length === 1) &&
        state.mayEdit &&
        tool() === "move"
      ) {
        const start = Number(gap.dataset.gapStart ?? "0");
        const pulled: Extract<Gesture, { kind: "gap" }> = {
          kind: "gap",
          from: local,
          screen: picked.screen,
          tree: treeOf(picked.screen)!,
          // Between several placed freely, all of them; else the one whose gap it is.
          nodes: space ? picked.nodes : [picked.nodes[0]!],
          axis: gap.dataset.gap === "y" ? "y" : "x",
          property: gap.dataset.gapProperty ?? "gap",
          start,
          value: start,
          among: null,
        };
        gesture = pulled;
        if (space)
          void spaceAmong(s(), picked.screen, picked.nodes).then((among) => {
            pulled.among = among;
          });
        return;
      }
      // A corner's handle rounds, a turning one turns: one element, in its own space.
      const cornerHandle = (event.target as Element)
        .closest("[data-corner]")
        ?.getAttribute("data-corner") as Corner | undefined;
      const turning = (event.target as Element).closest("[data-turn]") !== null;
      if (
        (cornerHandle !== undefined || turning) &&
        picked &&
        picked.nodes.length === 1 &&
        state.mayEdit &&
        tool() === "move"
      ) {
        const seen = s().boxes.get(picked.screen)?.[picked.nodes[0]!];
        if (!seen) return;
        const own = ownOfSeen(seen);
        const angle = seen.turned?.angle ?? 0;
        if (cornerHandle !== undefined)
          gesture = {
            kind: "corner",
            from: local,
            screen: picked.screen,
            nodes: picked.nodes,
            corner: cornerHandle,
            start: own,
            angle,
            radii: themeRadii(s().files.get(THEME_FILE)?.text ?? null),
            last: null,
          };
        else
          gesture = {
            kind: "turn",
            from: local,
            screen: picked.screen,
            nodes: picked.nodes,
            middle: { x: own.x + own.width / 2, y: own.y + own.height / 2 },
            aim: inScreen(picked.screen, worldOf(local)),
            start: angle,
            last: null,
          };
        return;
      }
      const handle = (event.target as Element)
        .closest("[data-handle]")
        ?.getAttribute("data-handle");
      // A drawing tool in hand makes its thing even on a handle: the press is the tool's.
      if (handle && picked && state.mayEdit && (tool() === "move" || tool() === "scale")) {
        const port = s().frame(picked.screen);
        const tree = treeOf(picked.screen);
        if (!port || !tree) return;
        const parent = tree?.nodes.get(picked.nodes[0]!)?.parent ?? null;
        const siblings = (parent ? (tree?.nodes.get(parent)?.children ?? []) : []).filter(
          (node) => !picked.nodes.includes(node),
        );
        // The handle is held from the press on: a drag before the frame answers is kept.
        const waiting: Extract<Gesture, { kind: "waiting" }> = {
          kind: "waiting",
          from: local,
          press: null,
          last: null,
          released: null,
        };
        gesture = waiting;
        const scale = tool() === "scale";
        const inside = scale && tree ? insideOf(tree, picked.nodes) : [];
        void Promise.all([
          port.looks([...picked.nodes, ...siblings, ...inside]),
          joinedDragOf(s(), picked.screen, picked.nodes),
        ]).then(([asked, joined]) => {
          const looks = asked.filter((look) => picked.nodes.includes(look.node));
          const boxes = looks.map((l) => l.box);
          if (boxes.length === 0) {
            resume(waiting, null);
            return;
          }
          // One turned thing is pulled on its own sides: from its own box, by its turn.
          const seen =
            picked.nodes.length === 1 && joined === null
              ? s().boxes.get(picked.screen)?.[picked.nodes[0]!]
              : undefined;
          const start = seen?.turned
            ? ownOfSeen(seen)
            : boxes.length === 1
              ? boxes[0]!
              : unionBoxes(boxes);
          resume(waiting, {
            kind: "resize",
            from: local,
            screen: picked.screen,
            // Named in the page the press was on: one changed meanwhile names them anew at once.
            tree,
            nodes: picked.nodes,
            handle: handle as ResizeHandle,
            start,
            looks,
            scale,
            inside: asked.filter((look) => inside.includes(look.node)),
            others: [
              ...asked.filter((look) => siblings.includes(look.node)).map((l) => l.box),
              ...(looks[0]?.parent ? [looks[0].parent.box] : []),
            ],
            joined,
            turn: seen?.turned?.angle ?? null,
            loose: loosePageOf(s(), picked) !== null,
          });
        });
        return;
      }
      if (
        (event.target as Element).closest("[data-screen-height]") &&
        state.selection.kind === "screens" &&
        state.selection.screens.length === 1 &&
        state.mayEdit
      ) {
        const screen = state.selection.screens[0]!;
        const start = state.heights.get(screen) ?? screenBox(state, screen)?.height ?? 0;
        gesture = { kind: "height", from: local, screen, start, height: start };
        return;
      }
      // With a drawing tool a press at a screen's very edge is the tool's, never its name's.
      const title =
        tool() === "move" || tool() === "scale"
          ? (event.target as Element)
              .closest("[data-screen-title]")
              ?.getAttribute("data-screen-title")
          : null;
      if (title) {
        const now = performance.now();
        const twice =
          !event.shiftKey && lastName?.screen === title && now - lastName.at < DOUBLE_PRESS_MS;
        lastName = twice ? null : { at: now, screen: title };
        if (twice && state.mayEdit) {
          // A page's name pressed twice is typed where it stands (Figma's).
          event.preventDefault();
          s().select({ kind: "screens", screens: [title] });
          s().setNaming(title);
          return;
        }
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
          duplicate: event.altKey,
          ...(!event.shiftKey && already.length > 1 && already.includes(title)
            ? { alone: title }
            : {}),
        };
        return;
      }
      const drawing = tool();
      if (
        drawing === "rectangle" ||
        drawing === "ellipse" ||
        drawing === "polygon" ||
        drawing === "star" ||
        drawing === "frame" ||
        drawing === "text"
      ) {
        if (state.mayEdit) {
          // A stroke makes something new: what was chosen before it is chosen no more, so no key
          // pressed after a stroke acts on a page nobody chose. Its page stays live until what is
          // drawn is made: its frame says where it lands.
          s().select(NOTHING_SELECTED);
          const page = screenAt(world)?.file;
          // Drawn in a layout it takes its place in it, shown by the gap's line while drawn (⌘:
          // it floats there); anywhere else it lies where it is drawn, over what stands there.
          const draw: Extract<Gesture, { kind: "draw" }> = {
            kind: "draw",
            from: local,
            tool: drawing,
            joins: null,
            awake: page === undefined ? () => {} : s().keepAwake(page),
          };
          gesture = draw;
          if (drawing !== "text") {
            componentPlaces.clear();
            void landingAt(world, "shape").then((landing) => {
              const place = landing ? screenBox(s(), landing.screen) : null;
              if (gesture !== draw || !landing?.line || !landing.outline || !place) return;
              const inWorld = (box: Box) => ({ ...box, x: box.x + place.x, y: box.y + place.y });
              draw.joins = { line: inWorld(landing.line), outline: inWorld(landing.outline) };
            });
          }
        }
        return;
      }
      if (drawing === "note") {
        gesture = {
          kind: "press",
          from: local,
          world,
          then: "none",
          screen: null,
          duplicate: false,
        };
        return;
      }
      // A pointer event's own count is always 0: a second press near and soon is a double one.
      // It means what the first one pressed, even where the view moved between the two (the
      // sheet a tap brought, a page that grew): a double tap writes in the words it hit.
      // A second press with ⌥ is a copy's drag starting, never a double press (c1/1.20).
      const now = performance.now();
      const double =
        lastPress !== null &&
        !event.altKey &&
        now - lastPress.at < DOUBLE_PRESS_MS &&
        Math.hypot(local.x - lastPress.x, local.y - lastPress.y) < DRAG_START * 2;
      const aimed = double ? lastPress!.world : world;
      const at = screenAt(aimed);
      if (!at) {
        if (!event.shiftKey) s().select(NOTHING_SELECTED);
        gesture = {
          kind: "press",
          from: local,
          world,
          then: "marquee",
          screen: null,
          duplicate: false,
        };
        return;
      }
      const press: Extract<Gesture, { kind: "press" }> = {
        kind: "press",
        from: local,
        world,
        then: "unknown",
        screen: at.file,
        duplicate: false,
      };
      gesture = press;
      const tree = treeOf(at.file);
      if (!tree) return;
      const before = double ? lastPress!.before : s().selection;
      lastPress = double ? null : { at: now, x: local.x, y: local.y, world, before };
      pastesAt = worldOf(local);
      const mode = event.metaKey || event.ctrlKey ? "deepest" : double ? "deeper" : "outer";
      const shift = event.shiftKey;
      const alt = event.altKey;
      const pressedAt = aimed === world ? { x: event.clientX, y: event.clientY } : clientOf(aimed);
      // A press on a picture wakes its page and is answered by it, the same pixels under it.
      const point = inScreen(at.file, aimed);
      void s()
        .hitAt(at.file, point)
        .then((chain) => {
          // No answer (the page is not there to ask) is no press: it chooses nothing, never the
          // page as if nothing stood under it.
          if (chain === null || token !== pressToken) {
            settlePress(press, "none", false);
            return;
          }
          // Another variant in a component's card: the press makes it the one drawn and edited.
          const variant = chain.at(-1)?.variant;
          if (variant !== undefined && designFileKind(at.file) === "part" && s().mayEdit) {
            s().chooseCardVariant(at.file, variant);
            settlePress(press, "none", false);
            return;
          }
          // One who may only look and presses twice to change it: the way to edit answers.
          if (mode === "deeper" && !s().mayEdit) s().askEdit();
          const current = s().selection;
          const offered =
            mode === "deepest" ? chain.map((c) => c.node) : pressable(chain, tree, at.box);
          // A double press goes one step in from what its first press chose, picked against what
          // was selected before that press (the first one's answer may still be on its way).
          const first =
            mode === "deeper"
              ? pickNode({
                  chain: offered,
                  selection: before,
                  screen: at.file,
                  tree,
                  mode: "outer",
                })
              : null;
          // Chosen parts of a joined shape are unseen (the outline is what is drawn) or bitten
          // away: a press within one's frame takes them, as on anything chosen.
          const boxes = s().boxes.get(at.file);
          const heldPart =
            mode === "outer" && current.kind === "nodes" && current.screen === at.file
              ? current.nodes.find((each) => {
                  const box = boxes?.[each];
                  return (
                    joinOfPart(tree, each) !== null && box !== undefined && contains(box, point)
                  );
                })
              : undefined;
          const node =
            heldPart ??
            pickNode({
              chain: offered,
              selection:
                first === null ? current : { kind: "nodes", screen: at.file, nodes: [first] },
              screen: at.file,
              tree,
              mode,
            });
          if (!node) {
            if (!shift) s().select({ kind: "screens", screens: [at.file] });
            settlePress(press, "marquee", false);
            return;
          }
          const wasSelected =
            current.kind === "nodes" && current.screen === at.file ? current.nodes : [];
          // A double press on a path, or on its drawing selected, moves its points.
          const path = mode === "deeper" && s().mayEdit ? pathOf(tree, node) : null;
          const svg = path ? (tree.nodes.get(path)?.parent ?? null) : null;
          if (path && (wasSelected.includes(node) || (svg !== null && wasSelected.includes(svg)))) {
            {
              endPress(press);
              void editPath(at.file, path);
              return;
            }
          }
          // A double press on a picture selected alone opens its crop, as Crop does.
          const crop = actById("picture-crop");
          if (
            mode === "deeper" &&
            !shift &&
            wasSelected.length === 1 &&
            wasSelected[0] === node &&
            crop?.can(s())
          ) {
            endPress(press);
            runAct(store, crop, {});
            return;
          }
          // Inside a use of a component the person presses its elements: what is under the pointer
          // there, a whole line of words for any word of it. A double press on words writes in them
          // at once; on anything else it selects it. Once inside, a plain press stays inside: it
          // never jumps back out to the use (Escape goes out). The use alone changes
          // (`instanceSets.ts`).
          const deepest = chain.at(-1);
          const inner = deepest?.inner;
          // The use picked. A double press goes into it only from the use itself: from further
          // out it chooses the use, one step in, the same one its layer chooses.
          const use = partNameOf(tree.nodes.get(node)?.tag ?? "") !== null ? node : null;
          const composite =
            inner === undefined || use === null || deepest?.node !== use
              ? null
              : innerLine(s(), at.file, use, inner.node);
          const wasInside = use !== null && wasSelected.some((each) => each.startsWith(`${use}/`));
          const beforeHere =
            before.kind === "nodes" && before.screen === at.file ? before.nodes : [];
          const usePicked =
            use !== null && beforeHere.some((each) => each === use || each.startsWith(`${use}/`));
          if (
            composite !== null &&
            !shift &&
            ((mode === "deeper" && usePicked) || (mode === "outer" && wasInside))
          ) {
            const found = innerElement(s(), at.file, composite);
            if (found && mode === "deeper" && found.writable && s().mayEdit) {
              s().select({ kind: "nodes", screen: at.file, nodes: [composite] });
              s().setEditingText({ screen: at.file, node: composite, at: pressedAt });
              endPress(press);
              return;
            }
            if (found) {
              s().select({ kind: "nodes", screen: at.file, nodes: [composite] });
              settlePress(press, "none", false);
              return;
            }
          }
          // A double press on words writes in them, where it was pressed: selected before or not.
          const picked = tree.nodes.get(node);
          if (
            mode === "deeper" &&
            !shift &&
            (holdsWords(tree, node) ||
              (wasSelected.includes(node) && picked?.typable === true) ||
              componentFieldOf(s().files.get(at.file)?.text ?? "", tree, node) !== null) &&
            s().mayEdit
          ) {
            s().select({ kind: "nodes", screen: at.file, nodes: [node] });
            s().setEditingText({ screen: at.file, node, at: pressedAt });
            endPress(press);
            return;
          }
          // ⇧ on a selected element takes it out only once the press ends without a drag: a ⇧ or
          // ⇧⌥ drag moves or copies the selection, held to an axis.
          const unpick =
            shift && wasSelected.includes(node) ? { screen: at.file, node } : undefined;
          // A second plain press on the one thing selected goes one level in when it ends without
          // a drag; with several selected a press keeps them for its drag, and ended without one
          // it chooses the one pressed, as in Figma.
          const inward =
            mode === "outer" &&
            !shift &&
            hadKeys &&
            wasSelected.length === 1 &&
            wasSelected[0] === node
              ? // Into a use: its element under the pointer.
                (composite ??
                pickNode({ chain: offered, selection: current, screen: at.file, tree, mode: "in" }))
              : !shift && wasSelected.length > 1 && wasSelected.includes(node)
                ? node
                : null;
          // ⇧ on another page's element chooses it with what is chosen here.
          if (shift && current.kind === "nodes" && current.screen !== at.file) {
            s().select(toggledAcrossPages(current, at.file, node));
            settlePress(press, "none", false);
            return;
          }
          // A press on one of what is chosen on another page keeps them all for its drag; ended
          // without one, it chooses the one pressed.
          if (
            !shift &&
            current.kind === "nodes" &&
            current.also?.some((page) => page.screen === at.file && page.nodes.includes(node))
          ) {
            settlePress(press, s().mayEdit ? "move" : "none", alt, undefined, {
              screen: at.file,
              node,
            });
            return;
          }
          const nodes = wasSelected.includes(node)
            ? wasSelected
            : shift
              ? withAlso(tree, wasSelected, node)
              : [node];
          const also = shift && current.kind === "nodes" ? current.also : undefined;
          s().select({ kind: "nodes", screen: at.file, nodes, ...(also ? { also } : {}) });
          settlePress(
            press,
            s().mayEdit ? "move" : "none",
            alt,
            unpick,
            inward === null ? undefined : { screen: at.file, node: inward },
          );
        });
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") {
        fingerMove(event);
        return;
      }
      const local = localOf(event);
      if (saysPress !== null) {
        const from = localOf(saysPress);
        if ((event.buttons & 1) === 0) saysPress = null;
        else if (Math.hypot(local.x - from.x, local.y - from.y) >= DRAG_START) {
          const press = saysPress;
          saysPress = null;
          pressDown(press, "chrome");
        }
      }
      const pen = s().drag;
      if (pen?.kind === "pen") {
        penMove(pen, local, event.altKey, event.shiftKey);
        return;
      }
      if (!gesture) {
        hoverPoint = { local, target: event.target, meta: event.metaKey || event.ctrlKey };
        queueHover();
        return;
      }
      moveTo(local, keysOf(event));
      edgeFollow(local, keysOf(event));
    };

    /**
     * A drag held near the canvas's edge, or past it, takes the view along that way (as in Figma),
     * the faster the nearer and the further past, at the same speed on any display; what is dragged
     * keeps to the pointer. The edge is where the canvas is seen: beside what floats over it.
     */
    let edging: { local: Point; keys: Keys; at: number; frame: number } | null = null;
    const edgeWay = (local: Point): Point => {
      const { viewport, insetLeft, insetRight, insetBottom } = s();
      // Steadily faster the deeper: a quarter at the edge itself, whole three reaches past it.
      const along = (at: number, low: number, high: number) =>
        at < low + EDGE_REACH
          ? -Math.min(1, (low + EDGE_REACH - at) / EDGE_DEPTH)
          : at > high - EDGE_REACH
            ? Math.min(1, (at - high + EDGE_REACH) / EDGE_DEPTH)
            : 0;
      return {
        x: along(local.x, insetLeft, viewport.width - insetRight),
        y: along(local.y, 0, viewport.height - insetBottom),
      };
    };
    const edgeDrags = () =>
      gesture?.kind === "move" ||
      gesture?.kind === "resize" ||
      gesture?.kind === "marquee" ||
      gesture?.kind === "screens";
    const edgeFollow = (local: Point, keys: Keys) => {
      const way = edgeDrags() ? edgeWay(local) : { x: 0, y: 0 };
      if (way.x === 0 && way.y === 0) {
        if (edging) cancelAnimationFrame(edging.frame);
        edging = null;
        return;
      }
      if (edging) {
        edging.local = local;
        edging.keys = keys;
        return;
      }
      const tick = (now: number) => {
        if (!edging) return;
        const step = edgeWay(edging.local);
        if (!edgeDrags() || (step.x === 0 && step.y === 0)) {
          edging = null;
          return;
        }
        const ms = Math.min(50, now - edging.at);
        edging.at = now;
        s().panBy(-step.x * EDGE_SPEED * ms, -step.y * EDGE_SPEED * ms);
        moveTo(edging.local, edging.keys);
        edging.frame = requestAnimationFrame(tick);
      };
      edging = { local, keys, at: performance.now(), frame: requestAnimationFrame(tick) };
    };

    /** The gesture under way follows the pointer; a waiting one keeps the newest place. */
    const moveTo = (local: Point, keys: Keys) => {
      if (!gesture || stillHeld() === "ended") return;
      lastHand = { local, keys };
      if (gesture.kind === "waiting") {
        // Let go already: where the pointer wanders after it changes nothing.
        if (gesture.released === null) gesture.last = { local, keys };
        return;
      }
      const zoom = s().view.zoom;
      // ⇧ holds a move to the axis it went further along: elements, screens, copies with ⌥.
      const held = keys.shiftKey && (gesture.kind === "move" || gesture.kind === "screens");
      const { x: dx, y: dy } = heldToAxis(
        { x: (local.x - gesture.from.x) / zoom, y: (local.y - gesture.from.y) / zoom },
        held,
      );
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
          s().setHover(null);
          if (press.then === "none") {
            gesture = null;
            return;
          }
          // From here the press is a drag, whatever the frame still has to say.
          const waiting: Extract<Gesture, { kind: "waiting" }> = {
            kind: "waiting",
            from: press.from,
            press,
            last: { local, keys },
            released: null,
          };
          gesture = waiting;
          if (press.then !== "unknown") void startFor(press, waiting);
          return;
        }
        case "move": {
          // ⌥ held now makes it a copy, pressed before the press or on the way, as in Figma.
          gesture.duplicate = gesture.joined === null && keys.altKey;
          const by = { x: dx, y: dy };
          const port = s().frame(gesture.screen);
          if (gesture.free) {
            const start = unionBoxes(gesture.looks.map((l) => l.box));
            const moved = { ...start, x: start.x + dx, y: start.y + dy };
            const snapped = keys.metaKey
              ? { dx: 0, dy: 0, guides: [] }
              : snapBox(
                  moved,
                  gesture.others,
                  SNAP / zoom,
                  snapLinesOf(s(), gesture.screen, {
                    child: gesture.nodes[0],
                    box: gesture.origin?.box,
                  }),
                );
            // Snapping never pulls a held move off its axis.
            const total = heldToAxis({ x: dx + snapped.dx, y: dy + snapped.dy }, held, {
              x: dx,
              y: dy,
            });
            if (gesture.joined) {
              // The parts are unseen: what is seen move is the outline they make; they travel
              // too, in the shape's own units, so their frame follows.
              const [sx, , , sy] = gesture.joined.toScreen;
              port?.post({
                kind: "preview",
                nodes: gesture.nodes,
                set: { translate: `${total.x / sx}px ${total.y / sy}px` },
                attributes: joinedPreview(gesture.joined, start, {
                  ...start,
                  x: start.x + total.x,
                  y: start.y + total.y,
                }),
              });
            } else {
              port?.post({
                kind: "preview",
                nodes: gesture.nodes,
                set: { ...HELD_LOOK, translate: `${total.x}px ${total.y}px` },
                copy: gesture.duplicate,
                lift: true,
              });
            }
            // Held over a layout it joins there where let go, shown by the gap's line (⌘: it
            // floats where it is put, as in Figma).
            let drop: Extract<NonNullable<ReturnType<typeof s>["drag"]>, { kind: "move" }>["drop"] =
              null;
            if (!gesture.joined) {
              const world = worldOf(local);
              if (screenAt(world)?.file === gesture.screen) {
                soughtAt = { screen: gesture.screen, point: inScreen(gesture.screen, world) };
                void seekTarget(gesture);
              } else gesture.into = null;
              const into = keys.metaKey ? null : gesture.into;
              if (into) {
                const place = dropAmong(
                  into.children,
                  into.axis,
                  inScreen(into.screen, world),
                  into.box,
                  readsReversed(into.children, into.axis),
                );
                drop = {
                  screen: into.screen,
                  parent: into.parent,
                  index: place.index,
                  line: place.line,
                  outline: into.box,
                };
              }
            }
            s().setDrag({
              kind: "move",
              screen: gesture.screen,
              nodes: gesture.nodes,
              by: total,
              drop,
              guides: drop ? [] : snapped.guides,
            });
            return;
          }
          port?.post({
            kind: "preview",
            nodes: gesture.nodes,
            set: { ...HELD_LOOK, translate: `${dx}px ${dy}px` },
            copy: gesture.duplicate,
            lift: true,
          });
          // The parent under the pointer, in whichever screen it is over.
          const world = worldOf(local);
          const over = screenAt(world);
          if (over) {
            soughtAt = { screen: over.file, point: inScreen(over.file, world) };
            void seekTarget(gesture);
          }
          const target = gesture.target;
          const home =
            target !== null &&
            target.screen === gesture.screen &&
            target.parent === gesture.originParent;
          // Over the empty ground it lands nowhere: let go there, it stays where it was.
          // Its place is where the pointer is, as in Figma, among its own siblings too: past a
          // neighbour's middle after it, before it short of that.
          if (over && target && target.fits) {
            judge(gesture, {
              screen: target.screen,
              parent: target.parent,
              point: inScreen(target.screen, world),
              home,
            });
          } else gesture.judged = null;
          const now = judgedNow(gesture);
          const drop = now && {
            screen: now.screen,
            parent: now.parent,
            index: now.index,
            line:
              (now.judged.home && !gesture.duplicate) || now.judged.free ? null : now.judged.line,
            outline: now.judged.home && !gesture.duplicate ? null : now.judged.outline,
          };
          arrangeRoom(gesture, now);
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
        case "link": {
          const to = worldOf(local);
          s().setHover(null);
          s().setDrag({
            kind: "link",
            screen: gesture.screen,
            node: gesture.nodes[0]!,
            to,
            over: linkTarget(gesture.screen, to),
          });
          return;
        }
        case "corner": {
          const world = worldOf(local);
          const pulled = cornerPull(
            gesture.start,
            gesture.angle,
            gesture.corner,
            inScreen(gesture.screen, world),
          );
          // The theme's radii, none and full catch it; ⌘ holds it free.
          const radius: HeldRadius = keys.metaKey
            ? { kind: "length", px: Math.round(pulled) }
            : snappedRadius(
                pulled,
                gesture.radii,
                Math.min(gesture.start.width, gesture.start.height) / 2,
                SNAP / zoom,
              );
          const alone = keys.altKey;
          gesture.last = { radius, alone };
          s().setDrag({
            kind: "corner",
            screen: gesture.screen,
            node: gesture.nodes[0]!,
            corner: gesture.corner,
            radius,
            alone,
            at: world,
          });
          s().preview(gesture.screen, cornerEdit(gesture.nodes, gesture.corner, alone, radius));
          return;
        }
        case "turn": {
          const world = worldOf(local);
          const angle = turnAngle(
            gesture.middle,
            gesture.aim,
            inScreen(gesture.screen, world),
            gesture.start,
            keys.shiftKey,
          );
          gesture.last = angle;
          s().setDrag({
            kind: "turn",
            screen: gesture.screen,
            node: gesture.nodes[0]!,
            angle,
            at: world,
          });
          s().preview(gesture.screen, turnEdit(gesture.nodes, angle));
          return;
        }
        case "resize": {
          // A thing that keeps its proportion (its W and H kept together) keeps it here too.
          const keepRatio =
            keys.shiftKey ||
            gesture.scale ||
            gesture.looks.some((look) => /^[\d.]/u.test(look.style["aspect-ratio"] ?? ""));
          const sized =
            gesture.turn === null
              ? resizeBox(gesture.start, gesture.handle, { x: dx, y: dy }, keepRatio, keys.altKey)
              : turnedResize(
                  gesture.start,
                  gesture.turn,
                  gesture.handle,
                  { x: dx, y: dy },
                  keepRatio,
                  keys.altKey,
                );
          // Edges and sizes snap (⌘ holds them free); a kept ratio, a middle-out resize or a
          // turned thing, whose sides lie aslant, does not.
          // A loose thing's own page is no edge to snap to: it is the page.
          const snapped =
            keys.metaKey || keepRatio || keys.altKey || gesture.turn !== null || gesture.loose
              ? { box: sized, guides: [] }
              : snapResize(
                  sized,
                  gesture.handle,
                  gesture.others,
                  SNAP / zoom,
                  snapLinesOf(s(), gesture.screen, {
                    child: gesture.nodes[0],
                    box: gesture.looks[0]?.parent?.box,
                  }),
                );
          const box = snapped.box;
          s().setDrag({
            kind: "resize",
            screen: gesture.screen,
            nodes: gesture.nodes,
            box,
            handle: gesture.handle,
            guides: snapped.guides,
            ...(gesture.loose ? { loose: true as const } : {}),
          });
          if (gesture.joined) {
            s()
              .frame(gesture.screen)
              ?.post({
                kind: "preview",
                nodes: [],
                set: {},
                attributes: joinedPreview(gesture.joined, gesture.start, box),
              });
          } else {
            // A loose thing fills its page, which the canvas draws at the box (`drag.loose`).
            s().preview(gesture.screen, {
              kind: "style",
              nodes: gesture.nodes,
              set: gesture.loose
                ? { width: px(box.width), height: px(box.height) }
                : resizeStyle(gesture, box),
            });
          }
          return;
        }
        case "screens":
          s().setDrag({ kind: "screens", screens: gesture.screens, by: { x: dx, y: dy } });
          return;
        case "pictures":
          s().setDrag({
            kind: "draw",
            tool: "rectangle",
            from: worldOf(gesture.from),
            to: worldOf(local),
          });
          return;
        case "height":
          gesture.height = Math.max(1, Math.round(gesture.start + dy));
          s().previewHeight(gesture.screen, gesture.height);
          return;
        case "gap": {
          gesture.value = Math.max(0, Math.round(gesture.start + (gesture.axis === "x" ? dx : dy)));
          const { screen, value } = gesture;
          const node = gesture.nodes[0]!;
          // Shown as set alone: the write's cleared row and column gaps would show as unset over
          // the shorthand, every card together while the number grows (c1/1.41).
          if (gesture.property === "space") {
            if (gesture.among)
              s()
                .frame(screen)
                ?.post({ kind: "arrange", moves: spacedMoves(gesture.among, value) });
          } else
            s().preview(screen, {
              kind: "style",
              nodes: [node],
              set: { [gesture.property]: `${String(value)}px` },
            });
          s().setDrag({ kind: "gap", screen, node, value, at: worldOf(local) });
          return;
        }
        case "marker": {
          const next = worldOf(local);
          const last = gesture.points.at(-1)!;
          if (Math.hypot(next.x - last.x, next.y - last.y) * s().view.zoom < 1.5) return;
          gesture.points = [...gesture.points, next];
          s().setDrag({ kind: "marker", points: gesture.points });
          return;
        }
        case "marquee":
        case "draw": {
          const from = worldOf(gesture.from);
          const to = worldOf(local);
          if (gesture.kind === "draw") {
            // A shape's corners meet the page's guides as a moved edge does (⌘ holds them free).
            const within = SNAP / s().view.zoom;
            const joins = keys.metaKey ? null : gesture.joins;
            // ⇧ square, ⌥ from its middle, as a box resized.
            const [a, b] = drawnCorners(
              keys.metaKey ? from : snapPointOf(s(), from, within),
              keys.metaKey ? to : snapPointOf(s(), to, within),
              keys.shiftKey,
              keys.altKey,
            );
            s().setDrag({
              kind: "draw",
              tool: gesture.tool,
              from: a,
              to: b,
              ...(joins ? { joins } : {}),
            });
          } else s().setDrag({ kind: "marquee", from, to });
          return;
        }
      }
    };

    const onPointerUp = (event: PointerEvent) => {
      saysPress = null;
      if (event.pointerType === "touch") {
        fingerUp(event);
        return;
      }
      if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
      keepKeys();
      const local = localOf(event);
      lift(local, keysOf(event));
    };
    /** The pointer let go: a drag still waiting on its frame ends when that answers, there. */
    const lift = (local: Point, keys: Keys) => {
      // A press let go before its page said what lies under it waits for that answer: what was
      // under the pointer when she pressed decides how it ends (`settlePress`), never a guess.
      if (gesture?.kind === "press" && gesture.then === "unknown")
        gesture = {
          kind: "waiting",
          from: gesture.from,
          press: gesture,
          last: null,
          released: null,
        };
      if (gesture?.kind === "waiting") gesture.released = { local, keys };
      else release(local, keys);
      letGoInTurn();
    };

    /** The gesture under way ends where the pointer let go. */
    const release = (local: Point, keys: Keys) => {
      if (stillHeld() === "ended") return;
      const done = gesture;
      gesture = null;
      const drag = s().drag;
      if (done?.kind === "marker") {
        // The line stays in sight until its note holds it.
        void (done.points.length < 2 ? Promise.resolve() : drawMark(store, done.points)).finally(
          () => {
            if (s().drag === drag) s().setDrag(null);
          },
        );
        return;
      }
      // A path being drawn or edited outlives each press; a shape drawn stands in sight until it is
      // made, however long its page takes to say where it lands.
      const shown = done?.kind === "draw" && done.tool !== "text" && drag?.kind === "draw";
      // A move stays in sight until it is let go into a change (`letGo`) or nothing.
      const moving = done?.kind === "move" && drag?.kind === "move";
      if (drag?.kind !== "pen" && !shown && !moving) s().setDrag(null);
      if (!done) return;
      const world = worldOf(local);
      switch (done.kind) {
        case "press":
          if (done.unpick) {
            const { screen, node } = done.unpick;
            s().select(toggledAcrossPages(s().selection, screen, node));
            return;
          }
          if (done.alone !== undefined) {
            s().select({ kind: "screens", screens: [done.alone] });
            return;
          }
          if (done.goIn && tool() === "move") {
            s().select({ kind: "nodes", screen: done.goIn.screen, nodes: [done.goIn.node] });
            return;
          }
          if (tool() === "note" && s().mayEdit) placeNote(world);
          return;
        case "move": {
          // ⌥ as the pointer lets go decides: a copy, or the thing itself.
          finishMove({ ...done, duplicate: keys.altKey }, drag, world);
          // Let go into nothing after all (refused, or the same text): nothing comes to take it.
          if (letGoOn && s().files.get(letGoOn.screen)?.text === letGoOn.text)
            giveBack(letGoOn.screen);
          if (!letGoOn && s().drag === drag) s().setDrag(null);
          // Its outline stays on what it holds until the page comes, by the names it has now.
          const kept = s().drag;
          const chosen = selectedNodes();
          if (letGoOn && kept?.kind === "move" && chosen?.screen === kept.screen)
            s().setDrag({ ...kept, nodes: chosen.nodes });
          // What its carrier held is chosen again, where it went.
          if (letGoOn && chosen) pickCarried(store, chosen.screen, chosen.nodes, done.depths);
          letGoOn = null;
          return;
        }
        case "link":
          finishLink(done, world);
          return;
        case "corner":
          // One pull, one step: as the panel's corners write it.
          s().preview(done.screen, null);
          if (done.last !== null)
            s().edit(done.screen, [
              cornerEdit(done.nodes, done.corner, done.last.alone, done.last.radius),
            ]);
          return;
        case "turn":
          s().preview(done.screen, null);
          if (done.last !== null && done.last !== done.start)
            s().edit(done.screen, [turnEdit(done.nodes, done.last)]);
          return;
        case "resize":
          if (drag?.kind === "resize") {
            s().preview(done.screen, null);
            if (done.joined) {
              s().edit(done.screen, joinedEdits(done.joined, done.start, drag.box));
              return;
            }
            const ratio = done.start.width > 0 ? drag.box.width / done.start.width : 1;
            // With K, what is inside scales too, each by the lengths it sets itself: one change.
            const inside: ScreenEdit[] = done.scale
              ? done.inside.flatMap((look) => {
                  const set = scaledLengths(look, ratio, true);
                  return Object.keys(set).length > 0
                    ? [{ kind: "style" as const, nodes: [look.node], set }]
                    : [];
                })
              : [];
            s().edit(done.screen, [
              { kind: "style", nodes: done.nodes, set: resizeStyle(done, drag.box) },
              ...inside,
            ]);
          }
          return;
        case "screens":
          if (drag?.kind === "screens" && done.duplicate) {
            copyScreens(store, done.screens, (_, place) => ({
              x: place.x + drag.by.x,
              y: place.y + drag.by.y,
            }));
          } else if (
            drag?.kind === "screens" &&
            done.screens.length === 1 &&
            loosePageOf(s(), selectedNodes()) === done.screens[0] &&
            s().screens.some((file) => {
              const box = file === done.screens[0] ? null : screenBox(s(), file);
              return box !== null && contains(box, world);
            })
          ) {
            // A loose thing let go over a page goes into it (`looseInto`).
            void looseInto(done.screens[0]!, drag.by, world);
          } else if (drag?.kind === "screens") {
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
          const previous = keys.shiftKey ? s().selection : NOTHING_SELECTED;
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
          // The stroke is done: its tool is put down now, never when what it draws lands (a slow
          // page's answer), by then maybe the tool the person picked for the next stroke.
          if (s().tool === done.tool) s().setTool("move");
          // A text: a drag is a box of that width its words wrap in; a press, words that hug.
          if (done.tool === "text") {
            const from = drag?.kind === "draw" ? drag.from : worldOf(done.from);
            const wide = Math.abs(world.x - from.x) * s().view.zoom >= DRAG_START * 2;
            if (wide) placeText(from, world, done.awake);
            else s().inTurn(() => textAt(from, local).finally(done.awake));
            return;
          }
          // From the press to where it let go: a press alone, or a drag too quick to be seen
          // moving, still draws (a click, the tool's own size).
          s().inTurn(() =>
            placeShape(
              done.tool,
              drag?.kind === "draw" ? drag.from : worldOf(done.from),
              drag?.kind === "draw" ? drag.to : world,
              keys.metaKey,
            ).finally(() => {
              done.awake();
              if (s().drag === drag) s().setDrag(null);
            }),
          );
          return;
        case "pictures": {
          const files = done.files;
          const box = boxBetween(worldOf(done.from), world);
          if (box.width < 8 || box.height < 8 || !screenAt({ x: box.x, y: box.y })) {
            s().inTurn(() => placeMiddle(files));
            return;
          }
          // Into the box dragged for them: the first takes it, the rest stand beside it.
          s().inTurn(async () => {
            const landing = await landingAt({ x: box.x, y: box.y }, "words");
            if (landing) await putPictures(landing, files, box);
          });
          return;
        }
        case "gap":
          if (done.property === "space") {
            s().frame(done.screen)?.post({ kind: "arrange", moves: {} });
            if (done.among && done.value !== done.start)
              s().edit(done.screen, spacedEdits(done.among, done.value));
            return;
          }
          // As the Gap field writes it: one undo step.
          s().preview(done.screen, null);
          if (done.value !== done.start)
            s().edit(done.screen, gapEdit(done.nodes[0]!, done.property, done.value));
          return;
        case "height":
          // The screen's own height, as its Height field writes it: one undo step.
          s().previewHeight(done.screen, done.start, false);
          if (done.height !== done.start) {
            s().edit(done.screen, { kind: "head", height: done.height });
          }
          return;
        case "pan": {
          if (!done.opens || Math.hypot(local.x - done.from.x, local.y - done.from.y) >= 4) return;
          const pressed = screenAt(world);
          if (pressed) open(pressed.file);
          return;
        }
        case "waiting":
          return;
      }
    };

    /** Elements named in a tree, named in the screen's tree today; null when one is gone. */
    const follow = (
      screen: string,
      before: ScreenTree,
      nodes: ReadonlyArray<NodeId>,
    ): ReadonlyArray<NodeId> | null => {
      const now = treeOf(screen);
      if (!now) return null;
      if (now === before) return nodes;
      const map = followTrees(before, now, nodes);
      const out = nodes.map((node) => map.get(node));
      return out.every((node) => node !== undefined) ? (out as NodeId[]) : null;
    };

    /** A drop named in its target's tree, named today: its parent, and the child it goes before. */
    const followDrop = (
      drop: Extract<NonNullable<ReturnType<typeof s>["drag"]>, { kind: "move" }>["drop"],
      target: DropTarget | null,
    ) => {
      if (!drop || !target || target.screen !== drop.screen || target.parent !== drop.parent) {
        return drop;
      }
      const now = treeOf(drop.screen);
      if (!now || now === target.tree) return drop;
      const before = target.tree.nodes.get(drop.parent)?.children ?? [];
      const anchor = before[drop.index];
      const named = follow(
        drop.screen,
        target.tree,
        anchor ? [drop.parent, anchor] : [drop.parent],
      );
      if (!named) return null;
      const children = now.nodes.get(named[0]!)?.children ?? [];
      return {
        ...drop,
        parent: named[0]!,
        index: named[1] ? children.indexOf(named[1]) : children.length,
      };
    };

    const finishMove = (
      given: Extract<Gesture, { kind: "move" }>,
      drag: ReturnType<typeof s>["drag"],
      /** Where the pointer let go. */
      world: Point,
    ) => {
      let done = given;
      const session = s();
      if (drag?.kind !== "move") {
        session.preview(done.screen, null);
        return;
      }
      // An agent may have written the screen meanwhile: the dragged elements are found again in
      // today's text, or the drag ends where it began and says why.
      const followed = follow(done.screen, done.tree, done.nodes);
      if (!followed) {
        giveBack(done.screen);
        // A page taken away under the hand is told with who did it and a way back (`ownWork`).
        if (s().files.has(done.screen)) session.say(DRAG_LOST);
        return;
      }
      done = { ...done, nodes: followed };
      // Let go over the empty ground: it stands there loose, out of its page (⌥: a copy).
      if (!done.joined && !screenAt(world) && done.nodes.every((node) => !node.includes("/"))) {
        outToGround(done, drag.by);
        return;
      }
      /**
       * With ⌥ the copies are made and placed in one step, so one undo takes the copy back whole:
       * the copies' names come from making them in today's text, and the next edits name them.
       */
      const copiedThen = (
        place: (copies: ReadonlyArray<NodeId>) => ReadonlyArray<ScreenEdit>,
      ): ReturnType<typeof session.edit> => {
        const copy: ScreenEdit = { kind: "duplicate", nodes: done.nodes };
        const text = session.files.get(done.screen)?.text;
        const copies =
          text === undefined
            ? undefined
            : applyEdit(text, copy, session.files.get(THEME_FILE)?.text ?? null)?.selection;
        return copies ? session.edit(done.screen, [copy, ...place(copies)]) : null;
      };
      if (done.joined) {
        letGo(done.screen);
        const start = unionBoxes(done.looks.map((look) => look.box));
        session.edit(
          done.screen,
          joinedEdits(done.joined, start, {
            ...start,
            x: start.x + drag.by.x,
            y: start.y + drag.by.y,
          }),
        );
        return;
      }
      if (done.free) {
        // Let go over another page: it goes into that page where it is seen.
        const over = screenAt(world);
        if (over && over.file !== done.screen && done.nodes.every((node) => !node.includes("/"))) {
          void moveFreeInto(done, drag.by, over.file);
          return;
        }
        const set = (look: NodeLook): Record<string, string> => {
          const left = Number.parseFloat(look.style.left ?? "");
          const top = Number.parseFloat(look.style.top ?? "");
          const parentBox = look.parent?.box ?? { x: 0, y: 0 };
          return {
            left: px((Number.isFinite(left) ? left : look.box.x - parentBox.x) + drag.by.x),
            top: px((Number.isFinite(top) ? top : look.box.y - parentBox.y) + drag.by.y),
          };
        };
        letGo(done.screen);
        const placedBy = (place: (nodes: ReadonlyArray<NodeId>) => ReadonlyArray<ScreenEdit>) =>
          done.duplicate ? copiedThen(place) : session.edit(done.screen, place(done.nodes));
        // Let go over a layout: it takes its place there, out of where it stood free.
        // Named in today's text: a copy, or an agent's write, renames what follows it.
        const into = followDrop(drag.drop, done.into);
        if (into && into.screen === done.screen) {
          const joined = placedBy((nodes) => [
            {
              kind: "style",
              nodes,
              set: { position: null, left: null, top: null, right: null, bottom: null },
            },
            { kind: "move", nodes, parent: into.parent, index: into.index },
          ]);
          if (!joined) session.say("That element cannot go there.");
          return;
        }
        // One edit per element: each keeps its own offset.
        let copies: ReadonlyArray<NodeId> = [];
        const placed = placedBy((nodes) => {
          copies = nodes;
          return nodes.map((node, i) => ({
            kind: "style",
            nodes: [node],
            set: set(done.looks[i] ?? done.looks[0]!),
          }));
        });
        if (done.duplicate && placed)
          rememberCopies(
            store,
            done.screen,
            copies,
            done.looks.map((look) => look.box),
          );
        return;
      }
      letGo(done.screen);
      const settleRoom = () => giveBack(done.screen);
      // Where the line said last, among the children as they stand now: never judged again here.
      const drop = drag.drop === null ? null : judgedNow(done);
      if (!drop) {
        settleRoom();
        // Where it was let go was there no more: never a drop gone in silence.
        if (drag.drop !== null) session.say(DROP_LOST);
        return;
      }
      // Into a box that lays nothing out it stands free, where it was let go, as wide as it was.
      const free = drop.judged.free;
      if (free) {
        const ground = drop.judged.outline;
        const freeIn = (nodes: ReadonlyArray<NodeId>): ReadonlyArray<ScreenEdit> => [
          ...(free.anchor
            ? [{ kind: "style" as const, nodes: [drop.parent], set: { position: "relative" } }]
            : []),
          ...nodes.map((node, at) => {
            const look = done.looks[at] ?? done.looks[0]!;
            return {
              kind: "style" as const,
              nodes: [node],
              // Its margins go as it stands free: it stands where it was held, to the pixel.
              set: {
                position: "absolute",
                left: px(look.box.x + drag.by.x - ground.x),
                top: px(look.box.y + drag.by.y - ground.y),
                width: px(look.box.width),
                margin: null,
              },
            };
          }),
          { kind: "move", nodes, parent: drop.parent, index: drop.index },
        ];
        if (
          !(done.duplicate ? copiedThen(freeIn) : session.edit(done.screen, freeIn(done.nodes)))
        ) {
          settleRoom();
          session.say("That element cannot go there.");
        }
        return;
      }
      const tree = treeOf(done.screen);
      const originParent =
        done.originParent === null
          ? undefined
          : follow(done.screen, done.tree, [done.originParent])?.[0];
      const children = tree?.nodes.get(originParent ?? "")?.children ?? [];
      const currentIndex = children.indexOf(done.nodes[0]!);
      const home = drop.screen === done.screen && drop.parent === originParent;
      if (
        home &&
        !done.duplicate &&
        (drop.index === currentIndex || drop.index === currentIndex + done.nodes.length)
      ) {
        settleRoom();
        // Pulled across the way its parent lays things out, it went nowhere: said, once.
        const layout = done.looks[0]?.parentLayout;
        const across = layout === "row" ? Math.abs(drag.by.y) : Math.abs(drag.by.x);
        const along = layout === "row" ? Math.abs(drag.by.x) : Math.abs(drag.by.y);
        if (
          layout !== "grid" &&
          layout !== undefined &&
          across > PULLED_ACROSS &&
          across > along * 2
        ) {
          const named =
            done.nodes.length === 1 ? tree?.nodes.get(done.nodes[0]!)?.label : undefined;
          session.say(
            `${named ?? "It"} can only go ${layout === "row" ? "left or right" : "up or down"} here.`,
          );
        }
        return;
      }
      // Into another screen: its source goes in there and, unless ⌥ copied it, out of here, as one
      // change: one undo puts it back where it was, never in neither screen.
      if (drop.screen !== done.screen) {
        const html = sourceOf(done.screen, done.nodes);
        const text = session.files.get(done.screen)?.text;
        const insert = {
          file: drop.screen,
          edits: [{ kind: "insert" as const, parent: drop.parent, index: drop.index, html }],
        };
        const nodes = done.nodes;
        const put = done.duplicate
          ? session.changeDesign({ screen: insert })
          : session.changeDesign({
              screen: insert,
              files: [
                {
                  file: done.screen,
                  apply: (now) =>
                    now === text ? applyEdit(now, { kind: "remove", nodes })?.text : undefined,
                  refused: "What you dragged was changed meanwhile, so it stayed where it was.",
                },
              ],
            });
        settleRoom();
        if (!put) session.say("That element cannot go there.");
        return;
      }
      // The copies come in after the originals, which stay; the copies move. A place after the
      // originals moves on by as many as were copied.
      const moveTo = (nodes: ReadonlyArray<NodeId>): ReadonlyArray<ScreenEdit> => [
        {
          kind: "move",
          nodes,
          parent: drop.parent,
          index:
            home && done.duplicate && drop.index >= currentIndex + done.nodes.length
              ? drop.index + nodes.length
              : drop.index,
        },
      ];
      if (!(done.duplicate ? copiedThen(moveTo) : session.edit(done.screen, moveTo(done.nodes)))) {
        settleRoom();
        session.say("That element cannot go there.");
      }
    };

    /**
     * Things pulled out of a page and let go over the empty ground: each stands loose there
     * (`looseThingOf`), where it was seen and as large, on the paper its page stood on; out of the
     * page unless ⌥ copied it. One change: one undo puts it back.
     */
    const outToGround = (done: Extract<Gesture, { kind: "move" }>, by: Point) => {
      const session = s();
      const from = screenBox(session, done.screen);
      const tree = treeOf(done.screen);
      const text = session.files.get(done.screen)?.text;
      giveBack(done.screen);
      if (!from || !tree || text === undefined) return;
      const paper = tree.nodes.get(tree.body)?.attributes.get("class") ?? null;
      const theme = session.files.get(THEME_FILE)?.text ?? null;
      const pages: Array<{ file: string; changes: ReadonlyArray<FileChange> }> = [];
      for (const [at, node] of done.nodes.entries()) {
        const look = done.looks[at];
        const element = tree.nodes.get(node);
        if (!look || !element) return;
        const { box } = look;
        // What it took from the elements round it comes with it (its page wears their body's).
        const carried = inheritedLook(tree, node, theme);
        pages.push(
          newScreenChanges(
            session,
            { ...box, x: from.x + box.x + by.x, y: from.y + box.y + by.y },
            {
              title: element.label,
              body: nodeSource(text, tree, node).trim(),
              bodyClass: paper,
              classes: carried.classes,
              // At the page's corner, as large as it was seen; words keep to their lines' height.
              look: {
                ...carried.style,
                position: "absolute",
                left: "0px",
                top: "0px",
                right: null,
                bottom: null,
                margin: null,
                // Its own size written, never derived from a ratio its parent's width gave.
                "aspect-ratio": null,
                width: px(box.width),
                height: holdsWords(tree, node) ? null : px(box.height),
              },
            },
          ),
        );
      }
      session.changeDesign({
        ...(done.duplicate
          ? {}
          : { screen: { file: done.screen, edits: [{ kind: "remove", nodes: done.nodes }] } }),
        files: pages.flatMap((page) => page.changes),
      });
      // Made (a change of files alone answers no selection): what stands loose is chosen.
      if (pages.every((page) => s().files.has(page.file)))
        s().select({ kind: "screens", screens: pages.map((page) => page.file) });
    };

    /**
     * Freely placed things let go over another page: written into that page's body at the place
     * they are seen, and out of their own (kept with ⌥; a loose thing's own page goes, `away`), as
     * one change.
     */
    const moveFreeInto = async (
      done: Pick<Extract<Gesture, { kind: "move" }>, "screen" | "nodes" | "looks" | "duplicate">,
      by: Point,
      file: string,
      away?: FileChange,
    ) => {
      const session = s();
      const from = screenBox(session, done.screen);
      const to = screenBox(session, file);
      const tree = treeOf(done.screen);
      const target = treeOf(file);
      const text = session.files.get(done.screen)?.text;
      const [body] = target ? ((await (await session.wake(file))?.looks([target.body])) ?? []) : [];
      session.preview(done.screen, null);
      if (!from || !to || !tree || !target || text === undefined || !body) return;
      // What a free thing in the page's body stands against: the body when it places, else the page.
      const ground =
        body.position === "static"
          ? { x: 0, y: 0 }
          : {
              x: body.box.x + Number.parseFloat(body.style["border-left-width"] ?? "0"),
              y: body.box.y + Number.parseFloat(body.style["border-top-width"] ?? "0"),
            };
      let moved = text;
      // What each took from the elements round it, its own page's body too, comes with it, but
      // for what the page it goes into says the same way.
      const theme = session.files.get(THEME_FILE)?.text ?? null;
      const there = new Set(
        (target.nodes.get(target.body)?.attributes.get("class") ?? "").split(/\s+/u),
      );
      for (const node of done.nodes) {
        const carried = inheritedLook(tree, node, theme, true);
        const classes = carried.classes.filter((token) => !there.has(token));
        const element = readScreen(moved).nodes.get(node);
        if (element && classes.length > 0)
          moved =
            applyEdit(moved, {
              kind: "attribute",
              nodes: [node],
              name: "class",
              value: [element.attributes.get("class") ?? "", ...classes].join(" ").trim(),
            })?.text ?? moved;
        if (Object.keys(carried.style).length > 0)
          moved =
            applyEdit(moved, { kind: "style", nodes: [node], set: carried.style })?.text ?? moved;
      }
      for (const look of done.looks) {
        const origin = originOf(look);
        const left = Number.parseFloat(look.style.left ?? "") || 0;
        const top = Number.parseFloat(look.style.top ?? "") || 0;
        moved =
          applyEdit(moved, {
            kind: "style",
            nodes: [look.node],
            set: {
              left: px(left + by.x + from.x + origin.x - to.x - ground.x),
              top: px(top + by.y + from.y + origin.y - to.y - ground.y),
              right: null,
              bottom: null,
            },
          })?.text ?? moved;
      }
      const placed = readScreen(moved);
      const html = done.nodes.map((node) => nodeSource(moved, placed, node).trim()).join("\n");
      const nodes = done.nodes;
      const insert = {
        file,
        edits: [
          {
            kind: "insert" as const,
            parent: target.body,
            index: target.nodes.get(target.body)?.children.length ?? 0,
            html,
          },
        ],
      };
      const put = done.duplicate
        ? session.changeDesign({ screen: insert })
        : session.changeDesign({
            screen: insert,
            files: [
              away ?? {
                file: done.screen,
                apply: (now) =>
                  now === text ? applyEdit(now, { kind: "remove", nodes })?.text : undefined,
                refused: "What you dragged was changed meanwhile, so it stayed where it was.",
              },
            ],
          });
      if (!put) session.say("That element cannot go there.");
      return put;
    };

    /**
     * A loose thing pulled over a page and let go: it goes into that page where it is seen, as a
     * free thing does between pages, and its own page goes in the same step (⌥: a copy goes in, the
     * loose one stays). False where no page stands under the pointer but its own.
     */
    const looseInto = async (page: string, by: Point, world: Point) => {
      const state = s();
      const over = state.screens.toReversed().find((file) => {
        const box = file === page ? null : screenBox(state, file);
        return box !== null && contains(box, world);
      });
      const node = loosePageOf(state, selectedNodes()) === page ? selectedNodes()!.nodes[0] : null;
      if (over === undefined || !node) return false;
      const looks = (await (await state.wake(page))?.looks([node])) ?? [];
      if (looks.length === 0) return false;
      const text = s().files.get(page)?.text;
      const put = await moveFreeInto(
        { screen: page, nodes: [node], looks, duplicate: false },
        by,
        over,
        {
          file: page,
          apply: (now) => (now === text ? null : undefined),
          refused: "What you dragged was changed meanwhile, so it stayed where it was.",
        },
      );
      return put !== null && put !== undefined;
    };

    // ── The pen ───────────────────────────────────────────────────────────────────────────────
    /** How near a press must come to a point or handle to take it, in the stage's pixels. */
    const PEN_REACH = 7;
    /**
     * The path whose points are edited, and its svg: where its own pixels start on the page, at
     * what scale, and, standing free at its own scale, where it stands in its parent (`refit`).
     */
    let penEdit: {
      path: NodeId;
      origin: Point;
      scale: number;
      refit: { readonly svg: NodeId; readonly at: Point } | null;
    } | null = null;

    const penLocal = (screen: string, local: Point) => inScreen(screen, worldOf(local));
    const nearPen = (screen: string, local: Point, target: Point) => {
      const place = screenBox(s(), screen);
      if (!place) return false;
      const view = s().view;
      const x = view.x + (place.x + target.x) * view.zoom;
      const y = view.y + (place.y + target.y) * view.zoom;
      return Math.hypot(x - local.x, y - local.y) <= PEN_REACH;
    };

    const penDown = (local: Point, world: Point, shift: boolean) => {
      const drag = s().drag;
      if (drag?.kind === "pen") {
        // A point or a handle under the press is taken; the first point closes a drawn path.
        for (let index = drag.points.length - 1; index >= 0; index -= 1) {
          const point = drag.points[index]!;
          for (const part of ["out", "in"] as const) {
            const handle = point[part];
            if (handle && nearPen(drag.screen, local, handle)) {
              gesture = { kind: "pen", from: local, index, part };
              return;
            }
          }
          if (nearPen(drag.screen, local, point)) {
            if (drag.editing === null && index === 0 && drag.points.length > 1) {
              s().setDrag({ ...drag, closed: true });
              finishPen();
              return;
            }
            gesture = { kind: "pen", from: local, index, part: "point" };
            return;
          }
        }
        if (drag.editing !== null) {
          finishPen();
          return;
        }
        const last = drag.points.at(-1);
        const free = penLocal(drag.screen, local);
        // ⇧ holds the line from the last point to steps of 45°.
        const at = shift && last ? heldToAngle(last, free) : free;
        s().setDrag({
          ...drag,
          points: [...drag.points, { x: at.x, y: at.y, in: null, out: null }],
          hover: null,
        });
        gesture = { kind: "pen", from: local, index: drag.points.length, part: "new" };
        return;
      }
      if (!s().mayEdit) return;
      const at = screenAt(world);
      if (!at) {
        s().say("Draw inside a page.");
        return;
      }
      const point = inScreen(at.file, world);
      penEdit = null;
      s().select(NOTHING_SELECTED);
      s().setDrag({
        kind: "pen",
        screen: at.file,
        points: [{ x: point.x, y: point.y, in: null, out: null }],
        closed: false,
        hover: null,
        editing: null,
      });
      gesture = { kind: "pen", from: local, index: 0, part: "new" };
    };

    const penMove = (
      drag: Extract<NonNullable<ReturnType<typeof s>["drag"]>, { kind: "pen" }>,
      local: Point,
      alt: boolean,
      shift: boolean,
    ) => {
      const at = penLocal(drag.screen, local);
      if (gesture?.kind !== "pen") {
        const last = drag.points.at(-1);
        if (drag.editing === null)
          s().setDrag({ ...drag, hover: shift && last ? heldToAngle(last, at) : at });
        return;
      }
      const { index, part } = gesture;
      const point = drag.points[index];
      if (!point) return;
      const mirror = (handle: Point) => ({ x: 2 * point.x - handle.x, y: 2 * point.y - handle.y });
      let next = point;
      if (part === "new") {
        // Pulling out from a new point makes it smooth: its handles mirror each other.
        if (Math.hypot(local.x - gesture.from.x, local.y - gesture.from.y) < DRAG_START) return;
        next = { ...point, out: at, in: mirror(at) };
      } else if (part === "point") {
        const dx = at.x - point.x;
        const dy = at.y - point.y;
        const shift = (handle: Point | null) =>
          handle ? { x: handle.x + dx, y: handle.y + dy } : null;
        next = { x: at.x, y: at.y, in: shift(point.in), out: shift(point.out) };
      } else {
        // A handle moved alone breaks the curve with ⌥; else its other side follows.
        const other = part === "in" ? "out" : "in";
        next = { ...point, [part]: at, ...(alt || !point[other] ? {} : { [other]: mirror(at) }) };
      }
      const points = drag.points.map((p, i) => (i === index ? next : p));
      s().setDrag({ ...drag, points, hover: null });
      // A path whose points are edited: the page's own line goes with the hand, never an older
      // line under the new one.
      // Its svg fitted to the line as the hand has it, as the write will fit it: the outline and
      // the side sheet's X, Y, W, H follow the point in the hand.
      if (drag.editing !== null && penEdit) {
        const fit = penFit(penEdit, points.map(ownOfPen(penEdit)), drag.closed);
        s()
          .frame(drag.screen)
          ?.post({
            kind: "preview",
            nodes: fit.svg === null ? [] : [fit.svg.node],
            set: fit.svg === null ? {} : { left: fit.svg.left, top: fit.svg.top },
            attributes: {
              [drag.editing]: { d: fit.d },
              ...(fit.svg === null
                ? {}
                : {
                    [fit.svg.node]: {
                      width: fit.svg.width,
                      height: fit.svg.height,
                      viewBox: fit.svg.viewBox,
                    },
                  }),
            },
          });
      }
    };

    /**
     * An edited path's line and, standing free at its own scale, its svg as large as the line
     * reaches, where it stands, the stroke's half beside: shown while the hand pulls and written
     * as it ends, the same numbers.
     */
    const penFit = (
      edit: NonNullable<typeof penEdit>,
      points: ReadonlyArray<PathPoint>,
      closed: boolean,
    ) => {
      const { refit } = edit;
      if (refit === null) return { d: pathData(points, closed, { x: 0, y: 0 }), svg: null };
      const bounds = pathBounds(points, closed);
      const pad = 1;
      const from = { x: Math.floor(bounds.x) - pad, y: Math.floor(bounds.y) - pad };
      const width = String(Math.ceil(bounds.x + bounds.width) + pad - from.x);
      const height = String(Math.ceil(bounds.y + bounds.height) + pad - from.y);
      return {
        d: pathData(points, closed, from),
        svg: {
          node: refit.svg,
          width,
          height,
          viewBox: `0 0 ${width} ${height}`,
          left: px(refit.at.x + from.x),
          top: px(refit.at.y + from.y),
        },
      };
    };

    /** A pen point on the page, in the edited path's own pixels. */
    const ownOfPen =
      ({ origin, scale }: { readonly origin: Point; readonly scale: number }) =>
      (p: PathPoint): PathPoint => {
        const back = (one: Point) => ({
          x: (one.x - origin.x) / scale,
          y: (one.y - origin.y) / scale,
        });
        return { ...back(p), in: p.in ? back(p.in) : null, out: p.out ? back(p.out) : null };
      };

    /** The path written: a new one into its screen, or an edited one's points. */
    const finishPen = () => {
      const drag = s().drag;
      if (drag?.kind !== "pen") return;
      s().setDrag(null);
      s().setTool("move");
      const session = s();
      if (drag.editing !== null && penEdit) {
        const points = drag.points.map(ownOfPen(penEdit));
        // What the hand showed stands until the page that holds it comes.
        s().preview(drag.screen, null, true);
        const fit = penFit(penEdit, points, drag.closed);
        penEdit = null;
        const line: ScreenEdit = {
          kind: "attribute",
          nodes: [drag.editing],
          name: "d",
          value: fit.d,
        };
        if (fit.svg === null) {
          session.edit(drag.screen, line);
          return;
        }
        const { node, width, height, viewBox, left, top } = fit.svg;
        const sized = (name: string, value: string): ScreenEdit => ({
          kind: "attribute",
          nodes: [node],
          name,
          value,
        });
        // One change: its line, and its svg as the hand last showed it.
        session.edit(drag.screen, [
          line,
          sized("width", width),
          sized("height", height),
          sized("viewBox", viewBox),
          { kind: "style", nodes: [node], set: { left, top } },
        ]);
        return;
      }
      if (drag.points.length < 2) return;
      const tree = treeOf(drag.screen);
      if (!tree) return;
      // The svg stands where its line does, as large as the line reaches (never its handles), the
      // stroke's half beside; its line and fill are the svg's own, so the drawing selected is what
      // the inspector colours.
      const bounds = pathBounds(drag.points, drag.closed);
      const pad = 1;
      const origin = { x: Math.floor(bounds.x) - pad, y: Math.floor(bounds.y) - pad };
      const width = Math.ceil(bounds.x + bounds.width) + pad - origin.x;
      const height = Math.ceil(bounds.y + bounds.height) + pad - origin.y;
      const d = pathData(drag.points, drag.closed, origin);
      const html = `<svg class="absolute left-[${origin.x}px] top-[${origin.y}px] overflow-visible" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-name="Path"><path d="${d}" /></svg>`;
      const children = tree.nodes.get(tree.body)?.children.length ?? 0;
      session.edit(drag.screen, { kind: "insert", parent: tree.body, index: children, html });
    };

    /** A path's points out of its `d`, placed where its svg stands, to be moved by hand. */
    const editPath = async (screen: string, path: NodeId) => {
      const tree = treeOf(screen);
      const node = tree?.nodes.get(path);
      const svg = node?.parent ? tree?.nodes.get(node.parent) : undefined;
      const d = node?.attributes.get("d");
      if (!tree || !node || !svg || !d) return;
      const [look] = (await (await s().wake(screen))?.looks([svg.id])) ?? [];
      if (!look) return;
      const [vx = 0, vy = 0, vw = look.box.width] = (svg.attributes.get("viewBox") ?? "")
        .split(/[\s,]+/u)
        .filter(Boolean)
        .map(Number);
      const scale = vw > 0 ? look.box.width / vw : 1;
      const origin = { x: look.box.x - vx * scale, y: look.box.y - vy * scale };
      const read = readPathData(d, { ...origin, scale });
      if (!read) {
        s().say("This path is drawn in a way the pen cannot edit.");
        return;
      }
      // Standing free at its own scale and holding nothing else, its svg fits its line anew once its
      // points are changed (what else it held would move with its pixels).
      // Where it stands as its own left and top say: its own pixels start there.
      const at = {
        x: Number.parseFloat(look.style.left ?? ""),
        y: Number.parseFloat(look.style.top ?? ""),
      };
      const free =
        scale === 1 &&
        svg.children.length === 1 &&
        (look.position === "absolute" || look.position === "fixed") &&
        vx === 0 &&
        vy === 0 &&
        Number.isFinite(at.x) &&
        Number.isFinite(at.y);
      penEdit = { path, origin, scale, refit: free ? { svg: svg.id, at } : null };
      s().setDrag({
        kind: "pen",
        screen,
        points: read.points,
        closed: read.closed,
        hover: null,
        editing: path,
      });
    };

    // ── Making things ────────────────────────────────────────────────────────────────────────
    /**
     * Puts a new element in at a point, where anything lands there (`landingAt`): in the gap
     * under the point of a container that lays its children out, else at the point itself, or
     * at `size`'s corner when it was drawn as a box.
     */
    const insertAt = async (
      world: Point,
      size: Box | null,
      html: (place: string) => string,
      look: Readonly<Record<string, string>> | null = null,
      carried: LandingKind = "words",
    ) => {
      const landing = await landingAt(world, carried);
      if (!landing) {
        s().say("Draw inside a page.");
        return null;
      }
      let place = "shrink-0";
      if (landing.free) {
        const point = inScreen(landing.screen, world);
        const left = landing.free.x + ((size?.x ?? point.x) - point.x);
        const top = landing.free.y + ((size?.y ?? point.y) - point.y);
        place = `absolute left-[${Math.round(left)}px] top-[${Math.round(top)}px]`;
      }
      const edits: ScreenEdit[] = [];
      if (landing.free?.anchor) {
        edits.push({ kind: "style", nodes: [landing.parent], set: { position: "relative" } });
      }
      edits.push({
        kind: "insert",
        parent: landing.parent,
        index: Math.min(
          landing.index,
          treeOf(landing.screen)?.nodes.get(landing.parent)?.children.length ?? 0,
        ),
        html: html(place),
      });
      // The look it starts in is its own, on the element just made: one change with it.
      if (look !== null) {
        const theme = s().files.get(THEME_FILE)?.text ?? null;
        let text = s().files.get(landing.screen)?.text ?? null;
        let made: ReadonlyArray<NodeId> = [];
        for (const edit of edits) {
          const done = text === null ? null : applyEdit(text, edit, theme);
          text = done?.text ?? null;
          made = done?.selection ?? [];
        }
        if (made.length > 0) edits.push({ kind: "style", nodes: made, set: look });
      }
      return { screen: landing.screen, applied: s().edit(landing.screen, edits) };
    };

    /**
     * A box drawn from a hair outside a page belongs to the page it lies on: the one covering at
     * least half of it, the box cut at the page's edges. None: it starts on the ground.
     */
    const drawnOn = (from: Point, to: Point): readonly [Point, Point] => {
      if (screenAt(from)) return [from, to];
      const drawn = boxBetween(from, to);
      const area = (box: Box) => Math.max(0, box.width) * Math.max(0, box.height);
      let best: { box: Box; covered: number } | null = null;
      for (const file of s().screens) {
        const box = screenBox(s(), file);
        if (!box || !intersects(box, drawn)) continue;
        const x = Math.max(box.x, drawn.x);
        const y = Math.max(box.y, drawn.y);
        const covered = area({
          x,
          y,
          width: Math.min(box.x + box.width, drawn.x + drawn.width) - x,
          height: Math.min(box.y + box.height, drawn.y + drawn.height) - y,
        });
        if (covered > (best?.covered ?? 0)) best = { box, covered };
      }
      if (best === null || best.covered * 2 < area(drawn)) return [from, to];
      const { box } = best;
      const inside = (point: Point): Point => ({
        x: Math.min(Math.max(point.x, box.x), box.x + box.width),
        y: Math.min(Math.max(point.y, box.y), box.y + box.height),
      });
      return [inside(from), inside(to)];
    };
    const placeShape = async (
      shape: CanvasTool,
      pressed: Point,
      released: Point,
      /** ⌘ held: it floats where it is drawn, in a layout too. */
      floating: boolean,
    ) => {
      const [from, to] = drawnOn(pressed, released);
      const at = screenAt(from);
      // A frame on the empty ground is a new screen of its size there; a press alone, a desktop's.
      if (!at && shape === "frame") {
        const box = boxBetween(from, to);
        newScreenAt(
          store,
          box.width < 2 || box.height < 2
            ? { x: from.x, y: from.y, width: DEFAULT_SCREEN_WIDTH, height: 900 }
            : box,
        );
        return;
      }
      const box = at
        ? boxBetween(inScreen(at.file, from), inScreen(at.file, to))
        : boxBetween(from, to);
      const width = Math.max(8, Math.round(box.width < 2 ? 100 : box.width));
      const height = Math.max(8, Math.round(box.height < 2 ? 100 : box.height));
      const colours = shapeColours(s().files.get("theme.css")?.text ?? null);
      // A polygon or a star is a drawing: its corners as points, its count and its star's inner
      // reach kept on it, which the inspector changes.
      const drawing = shape === "polygon" || shape === "star";
      const count = shape === "star" ? 5 : 6;
      const inner = shape === "star" ? 0.5 : null;
      const name =
        shape === "star"
          ? "Star"
          : shape === "polygon"
            ? "Polygon"
            : shape === "frame"
              ? "Frame"
              : shape === "ellipse"
                ? "Ellipse"
                : "Rectangle";
      const look =
        shape === "ellipse"
          ? `rounded-[50%] ${colours.fill}`
          : shape === "frame"
            ? `flex flex-col ${colours.ground}`
            : colours.fill;
      const html = (place: string) =>
        drawing
          ? `<svg class="${place} h-[${height}px] w-[${width}px] overflow-visible ${colours.fill.replace(/^bg-/u, "fill-")}" viewBox="0 0 ${width} ${height}" data-name="${name}" data-shape="${shape}" data-corners="${count}"${inner === null ? "" : ` data-inner="${inner}"`}><polygon points="${shapePoints(width, height, count, inner)}" /></svg>`
          : `<div class="${place} h-[${height}px] w-[${width}px] ${look}" data-name="${name}"></div>`;
      // A shape drawn on the empty ground stands as a small screen of its own, its size: what is
      // drawn is never only a preview.
      if (!at) {
        newScreenAt(
          store,
          { x: box.x, y: box.y, width, height },
          { title: name, body: html("absolute left-0 top-0") },
        );
        return;
      }
      await insertAt(from, box, html, null, floating ? "floating" : "shape");
    };

    const placeText = (world: Point, to: Point | null, awake: () => void = () => {}) => {
      // Every key from the press until the text's own frame takes the keys is the text's
      // (`textKeys`), wherever the focus is meanwhile.
      const keys = textKeys();
      let aimed: string | null = null;
      // Escape before any letter: the text is made and chosen, its field not opened.
      let left = false;
      const onKey = (event: KeyboardEvent) => {
        const taken = keys.press({
          key: event.key,
          modified: event.metaKey || event.ctrlKey || event.altKey,
          shift: event.shiftKey,
          composing: event.isComposing,
        });
        if (taken === "not") return;
        if (taken === "left") left = true;
        if (taken !== "taken") stopTaking();
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      /** Once its field is asked for, a frame that never takes the keys: they are its all the same. */
      let giveUp: ReturnType<typeof setTimeout> | undefined;
      const stopTaking = () => {
        window.removeEventListener("keydown", onKey, true);
        window.removeEventListener("pointerdown", onPress, true);
        document.removeEventListener("focusin", onFocus, true);
        if (giveUp !== undefined) clearTimeout(giveUp);
      };
      // A press outside the canvas (the chat box, a field of the panel) ends the taking at once.
      const onPress = (event: PointerEvent) => {
        const target = event.target;
        if (
          target instanceof Element &&
          stage.contains(target) &&
          target.closest("[data-canvas-chrome]") === null
        )
          return;
        keys.elsewhere();
        stopTaking();
      };
      // The text's own frame takes the keys itself from then on.
      const onFocus = (event: FocusEvent) => {
        const frame = event.target;
        if (frame instanceof HTMLIFrameElement && frame.getAttribute("data-screen") === aimed)
          stopTaking();
      };
      window.addEventListener("keydown", onKey, true);
      window.addEventListener("pointerdown", onPress, true);
      document.addEventListener("focusin", onFocus, true);
      /** Its field asked for: what was typed goes to its frame, and so does what comes. */
      const aimAt = (screen: string) => {
        aimed = screen;
        keys.aim((message) => s().frame(screen)?.post(message), s().editingText?.element);
        giveUp = setTimeout(stopTaking, 2000);
      };
      const at = screenAt(world);
      const box = at && to ? boxBetween(inScreen(at.file, world), inScreen(at.file, to)) : null;
      // In a layout a pressed text hugs its words too, as it does where it stands free.
      const size = (place: string) =>
        box !== null
          ? ` w-[${Math.round(box.width)}px]`
          : place.startsWith("absolute")
            ? ""
            : " w-fit";
      const look = textLookOf(store);
      void (look !== null || !at ? Promise.resolve(look) : pageTextFace(s(), at.file))
        .then((face) =>
          at
            ? insertAt(
                box === null ? world : { x: Math.min(world.x, to!.x), y: world.y },
                box,
                (place) => `<p class="${place}${size(place)}">${NEW_TEXT}</p>`,
                face,
              )
            : looseText(world, to, face),
        )
        .then((made) => {
          // The text it made, by its id on the page as it stands now: another person's step heard
          // meanwhile moves every place name after it on by one (`chosenIn`).
          const node = made?.applied
            ? chosenIn(s().files.get(made.screen), made.applied)[0]
            : undefined;
          // The text and the words typed into it are one step: one undo takes both back.
          if (made && node && !left) {
            s().setEditingText({ screen: made.screen, node }, { joinsLast: true });
            aimAt(made.screen);
            return;
          }
          stopTaking();
          if (made && node) s().select({ kind: "nodes", screen: made.screen, nodes: [node] });
        })
        .catch(stopTaking)
        .finally(awake);
    };

    /**
     * A text made on the empty ground: loose, a page of its own holding it alone, hugging its words
     * (its page as large as they are drawn, `hugWords`); pulled open, as wide as pulled.
     */
    const looseText = async (
      world: Point,
      to: Point | null,
      look: Readonly<Record<string, string>> | null,
    ) => {
      const wide = to !== null && Math.abs(to.x - world.x) >= 2 ? Math.abs(to.x - world.x) : null;
      const file = newScreenAt(
        store,
        {
          x: to === null ? world.x : Math.min(world.x, to.x),
          y: world.y,
          width: wide ?? LOOSE_TEXT_START.width,
          height: LOOSE_TEXT_START.height,
        },
        {
          title: "Text",
          body: `<p class="absolute left-0 top-0 ${wide === null ? "w-max" : `w-[${Math.round(wide)}px]`}">${NEW_TEXT}</p>`,
          look,
        },
      );
      const tree = file === null ? null : treeOf(file);
      const node = tree?.nodes.get(tree.body)?.children[0];
      if (file === null || node === undefined) return null;
      s().select({ kind: "nodes", screen: file, nodes: [node] });
      // Its field is written in its own frame: the frame stands before the writing begins.
      await s().wake(file);
      return { screen: file, applied: { text: s().files.get(file)!.text, selection: [node] } };
    };

    /** A press of the Text tool on words writes in them, where it was pressed; elsewhere a new text. */
    const textAt = async (world: Point, local: Point) => {
      const at = screenAt(world);
      const port = at ? await s().wake(at.file) : null;
      const tree = at ? treeOf(at.file) : null;
      const asked = at && port ? await port.hit(inScreen(at.file, world)) : [];
      // The page went before it answered: the press makes nothing.
      if (asked === null) return;
      const chain = asked;
      const words = chain
        .toReversed()
        .find((entry) => tree && holdsWords(tree, entry.node) && entry.inner === undefined);
      if (!at || !words) {
        placeText(world, null);
        return;
      }
      const rect = stage.getBoundingClientRect();
      s().select({ kind: "nodes", screen: at.file, nodes: [words.node] });
      s().setEditingText({
        screen: at.file,
        node: words.node,
        at: { x: rect.left + local.x, y: rect.top + local.y },
      });
    };

    const placeNote = (world: Point) => void putNote(store, world);

    /** Where Enter puts a new thing (world): the middle of what is chosen, else of the view. */
    const enterSpot = (): Point => {
      const state = s();
      const { selection } = state;
      const middle = (box: Box): Point => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
      if (selection.kind === "screens") {
        const box = screenBox(state, selection.screens[0]!);
        if (box) return middle(box);
      }
      if (selection.kind === "nodes") {
        const place = screenBox(state, selection.screen);
        const boxes = selection.nodes.flatMap(
          (node) => state.boxes.get(selection.screen)?.[node] ?? [],
        );
        const box = unionOf(boxes);
        if (place && box) return middle({ ...box, x: box.x + place.x, y: box.y + place.y });
      }
      const { viewport, insetLeft, insetRight } = state;
      return worldOf({
        x: insetLeft + (viewport.width - insetLeft - insetRight) / 2,
        y: viewport.height / 2,
      });
    };

    // ── Wheel and pinch ──────────────────────────────────────────────────────────────────────
    const onWheel = (event: WheelEvent) => {
      const pinch = isPinch(event);
      const whose = wheelOwnerAt(event.target, pinch);
      if (whose === "control") return;
      event.preventDefault();
      if (whose === "nobody") return;
      const local = localOf(event);
      if (pinch) {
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
    // Safari on a Mac says a pinch of the trackpad as gesture events, never as a wheel with ctrl:
    // each says its scale since the pinch began. Fingers on a screen pinch through their pointers.
    let pinched = 1;
    const onGestureStart = (event: Event) => {
      event.preventDefault();
      pinched = 1;
    };
    const onGestureChange = (event: Event) => {
      event.preventDefault();
      const { scale, clientX, clientY } = event as Event & GesturePinch;
      if (fingers.size > 0 || !(scale > 0) || wheelOwnerAt(event.target, true) !== "canvas") return;
      s().zoomAt(localOf({ clientX, clientY }), scale / pinched);
      pinched = scale;
    };

    // ── Keys ─────────────────────────────────────────────────────────────────────────────────
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.target !== stage) return;
      handleKey(event);
    };
    // A key pressed on a control of the design's room (a heading, a layer row, a tab) that works
    // nothing there is the canvas's, and the canvas takes the keys. Heard on the document, after
    // the controls' own handlers had their say.
    const room = designRoomOf(stage);
    const onRoomKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      // In a menu or dialog of the design's, a design key is no one else's and does nothing.
      if (inRoomPopup(event)) {
        if (withModifier(event) && actOfKey(event) !== null && !fieldKeeps(event)) {
          event.preventDefault();
        }
        return;
      }
      // A key pressed with the focus nowhere while the design is in hand is the canvas's, a key
      // it has no use for too: never the chat's box, never the app's.
      if (inHand && focusNowhere(target)) {
        stage.focus({ preventScroll: true });
        if (actOfKey(event) === null) {
          if (!withModifier(event)) event.preventDefault();
          return;
        }
        handleKey(event);
        return;
      }
      if (target === stage || !(target instanceof Node) || !room.contains(target)) return;
      if (!canvasHears(stage, event) || actOfKey(event) === null) return;
      if (isTyping(target)) settleField(target as HTMLElement);
      stage.focus({ preventScroll: true });
      handleKey(event);
    };
    // A menu or dialog opened from the room has its keys: they are the design's there too.
    let lastPopup: Element | null = null;
    const onFocusIn = (event: FocusEvent) => {
      const from = event.relatedTarget ?? lastPopup;
      lastPopup = null;
      if (closedOntoControl(stage, event.target, from)) {
        stage.focus({ preventScroll: true });
        return;
      }
      const popup = popupEntered(room, event);
      if (popup) {
        lastPopup = popup;
        // Known as the room's only now, after `onFocusAnywhere` judged the focus: the design is in
        // hand inside it, and once it goes away with the focus in it (a menu closed by Escape, the
        // browser says nothing then) the keys come back to the canvas.
        inHand = true;
        takeKeys(popup, (key) => withModifier(key) && actOfKey(key) !== null && !fieldKeeps(key));
        popupGone?.disconnect();
        popupGone = new MutationObserver(() => {
          if (popup.isConnected) return;
          popupGone?.disconnect();
          popupGone = null;
          if (inHand && focusNowhere(document.activeElement)) stage.focus({ preventScroll: true });
        });
        popupGone.observe(document.body, { childList: true, subtree: true });
      }
    };
    let popupGone: MutationObserver | null = null;
    // The design is in the person's hand from a press or a focus in its room (or a popup of it)
    // until one lands elsewhere. A focus that goes nowhere (the body) leaves it in hand.
    let inHand = ofRoom(room, document.activeElement);
    // A Tab past the room's last stop walks on out of the page, as the browser walks it: the
    // design is out of hand then, and the keys never come back to the canvas from there.
    let walking = false;
    const onPressAnywhere = (event: PointerEvent) => {
      inHand = ofRoom(room, event.target);
      // A press between two arrows (choosing something else, a field) ends their run.
      arrowLast = -Infinity;
      // A lift taken is only that touch's: the next one, anywhere (the menu's own lines, a bar,
      // the sheet), presses as ever. Its own end would not do: it never reaches the stage when
      // what the finger rested on is gone.
      liftTaken = false;
      walking = false;
    };
    const onFocusAnywhere = (event: FocusEvent) => {
      inHand = ofRoom(room, event.target);
    };
    // A list, a picker or a press of the room that goes away with the focus in it (a font chosen,
    // a press that unmounts) leaves the keys nowhere: they come back to the canvas while it is in
    // hand. Where the focus settles is known only once the browser moved it, at the next frame.
    // The keys given back to the canvas go on to the words of a text open for writing
    // (`keysToOpenText`): a list closing or Enter in a panel field never ends her text.
    const keysHome = () => stage.focus({ preventScroll: true });
    const onFocusOut = (event: FocusEvent) => {
      const walkedOut = walking;
      walking = false;
      if (event.relatedTarget !== null || !ofRoom(room, event.target)) return;
      requestAnimationFrame(() => {
        if (!focusNowhere(document.activeElement)) return;
        if (walkedOut) inHand = false;
        else if (inHand) keysHome();
      });
    };
    // Whatever a key but Tab does in the room, the keys never end up nowhere; Enter or Escape in a
    // field gives them back to the canvas once the field had them.
    const onRoomKeyCapture = (event: KeyboardEvent) => {
      // The focus a Tab moves leaves where it was in this press: `onFocusOut` reads it.
      walking = event.key === "Tab";
      if (walking) return;
      keysAfterField(event, keysHome);
    };
    const handleKey = (event: KeyboardEvent) => {
      // Never on what is chosen while a text is open: the key is her words'.
      if (keyToWords(store, stage, event)) return;
      const meta = event.metaKey || event.ctrlKey;
      const code = event.code;
      // Any key between two arrows but a modifier (Tab to the next, an undo) ends their run.
      if (!code.startsWith("Arrow") && !MODIFIER_KEYS.has(event.key)) arrowLast = -Infinity;
      const stop = () => {
        event.preventDefault();
        event.stopPropagation();
      };
      if (code === "Escape" && heldPictures) {
        stop();
        heldPictures = null;
        return;
      }
      // Escape in the midst of a stroke: nothing is drawn, nothing is chosen, the tool is put down.
      if (code === "Escape" && gesture?.kind === "draw") {
        stop();
        const draw = gesture;
        gesture = null;
        draw.awake();
        s().setDrag(null);
        s().setTool("move");
        s().select(NOTHING_SELECTED);
        return;
      }
      // Escape in the midst of a drag: what is carried goes back where it was, nothing changes, and
      // what is chosen stays chosen; letting go after it does nothing (as in Figma).
      if (
        code === "Escape" &&
        (gesture?.kind === "move" ||
          gesture?.kind === "resize" ||
          gesture?.kind === "screens" ||
          gesture?.kind === "marquee" ||
          gesture?.kind === "gap" ||
          gesture?.kind === "corner" ||
          gesture?.kind === "turn" ||
          gesture?.kind === "height")
      ) {
        stop();
        const held = gesture;
        gesture = null;
        if (
          held.kind === "move" ||
          held.kind === "resize" ||
          held.kind === "gap" ||
          held.kind === "corner" ||
          held.kind === "turn"
        )
          s().preview(held.screen, null);
        if (held.kind === "move" || (held.kind === "gap" && held.property === "space")) {
          arrangedKey = "";
          s().frame(held.screen)?.post({ kind: "arrange", moves: {} });
        }
        // A page's height pulled goes back to the height it had.
        if (held.kind === "height") s().previewHeight(held.screen, held.start, false);
        s().setDrag(null);
        return;
      }
      // ⇧F10 or the menu key: the menu of what is selected, under its corner, as a right press
      // on it opens it; with nothing selected, in the canvas's middle. A Mac's Chrome sends no
      // menu of its own for them.
      if (
        (event.key === "F10" && event.shiftKey && !meta && !event.altKey) ||
        event.key === "ContextMenu"
      ) {
        stop();
        const state = s();
        const { selection, view, viewport } = state;
        const world =
          selection.kind === "nodes"
            ? (() => {
                const place = screenBox(state, selection.screen);
                const box = state.boxes.get(selection.screen)?.[selection.nodes[0]!];
                return place && box
                  ? { x: place.x + box.x, y: place.y + box.y + box.height }
                  : null;
              })()
            : selection.kind === "screens"
              ? (() => {
                  const box = screenBox(state, selection.screens[0]!);
                  return box ? { x: box.x, y: box.y } : null;
                })()
              : null;
        state.setMenu({
          kind: "context",
          at:
            world === null
              ? { x: viewport.width / 2, y: viewport.height / 2 }
              : { x: view.x + world.x * view.zoom, y: view.y + world.y * view.zoom },
        });
        return;
      }
      // Held keys lend a tool for as long as they are down.
      const held = HELD_KEYS.find((each) => each.code === code)?.tool;
      if (held && !meta && !event.altKey && !event.shiftKey) {
        stop();
        if (!event.repeat) s().holdTool(held);
        return;
      }
      const pen = s().drag;
      if (pen?.kind === "pen") {
        if (code === "Enter" || code === "Escape") {
          stop();
          finishPen();
          return;
        }
        if ((code === "Backspace" || code === "Delete") && pen.editing === null) {
          stop();
          if (pen.points.length <= 1) {
            s().setDrag(null);
            s().setTool("move");
          } else s().setDrag({ ...pen, points: pen.points.slice(0, -1) });
          return;
        }
      }
      // Enter on a chosen path, or the drawing that holds one, opens its points, as a double press
      // on it does (Figma's); Escape closes them again.
      if (code === "Enter" && !meta && !event.shiftKey && !event.altKey && tool() === "move") {
        const state = s();
        const chosen = state.selection.kind === "nodes" ? state.selection : null;
        const tree = chosen?.nodes.length === 1 ? treeOf(chosen.screen) : null;
        const path = tree && state.mayEdit && chosen ? pathOf(tree, chosen.nodes[0]!) : null;
        if (chosen && path) {
          stop();
          void editPath(chosen.screen, path);
          return;
        }
      }
      // With a tool in hand Enter puts one in, from the keys alone: into what is chosen, else in
      // the middle of what is in view; it stands chosen, ready for the arrows.
      const making = tool();
      if (
        code === "Enter" &&
        !meta &&
        !event.shiftKey &&
        !event.altKey &&
        MADE_BY_ENTER.has(making) &&
        s().mayEdit
      ) {
        stop();
        const spot = enterSpot();
        // Put down as it is used, as a stroke's is.
        s().setTool("move");
        if (making === "text") placeText(spot, null);
        else if (making === "frame" && !screenAt(spot))
          s().inTurn(() => placeShape(making, spot, spot, false));
        else {
          const half = { x: spot.x - 50, y: spot.y - 50 };
          s().inTurn(() => placeShape(making, half, { x: half.x + 100, y: half.y + 100 }, false));
        }
        return;
      }
      if (code.startsWith("Arrow") && !meta) {
        stop();
        if (!s().mayEdit) return;
        const by = event.shiftKey ? 10 : 1;
        const [dx, dy] = [
          code === "ArrowLeft" ? -by : code === "ArrowRight" ? by : 0,
          code === "ArrowUp" ? -by : code === "ArrowDown" ? by : 0,
        ];
        if (!event.repeat && event.timeStamp - arrowLast >= ARROWS_RUN_MS) arrowHolds += 1;
        arrowLast = event.timeStamp;
        const hold = `hold:${String(arrowHolds)}`;
        s().inTurn(() => nudge(store, dx, dy, hold));
        return;
      }
      const digit = /^Digit(\d)$/u.exec(code)?.[1];
      if (
        digit !== undefined &&
        !meta &&
        !event.altKey &&
        !event.shiftKey &&
        s().mayEdit &&
        s().selection.kind === "nodes"
      ) {
        stop();
        const at = performance.now();
        s().inTurn(() =>
          s().selection.kind === "nodes" ? setOpacity(store, Number(digit), at) : undefined,
        );
        return;
      }
      // With nothing selected Tab leaves the canvas, as the browser walks the page.
      if (code === "Tab" && s().selection.kind === "none") return;
      const id = actOfKey(event);
      // A design handed on answers the view's keys alone: nothing else it could do is there.
      const act = id && (!opens || id.startsWith("zoom-")) ? actIn(acts, id) : undefined;
      if (!act) return;
      stop();
      runAct(store, act, { ask: asks ? ask : undefined, find: finds ? find : undefined });
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (HELD_KEYS.some((each) => each.tool !== null && each.code === event.code))
        s().holdTool(null);
    };
    const onBlur = () => s().holdTool(null);

    // ── Clipboard ────────────────────────────────────────────────────────────────────────────
    const copySelection = (event: ClipboardEvent, cut = false) => {
      const picked = carriedPicked(s());
      const state = s();
      if (picked) {
        const text = state.files.get(picked.screen)?.text;
        const tree = treeOf(picked.screen);
        if (!text || !tree) return false;
        const sources = picked.nodes.map((node) => ({
          node,
          html: nodeSource(text, tree, node).trim(),
        }));
        const html = sources.map((one) => one.html).join("\n");
        event.clipboardData?.setData("text/html", html);
        event.clipboardData?.setData("text/plain", html);
        // What it needs to look as it looks here, wherever it is pasted (`carriedLook.ts`).
        event.clipboardData?.setData(
          LOOK_TYPE,
          copiedLook(state, html, { screen: picked.screen, node: picked.nodes[0]! }),
        );
        // Where it came from: pasted with nothing chosen, it goes back there (`carriedHome.ts`).
        const home = copiedHome(state, picked.screen, sources, cut);
        if (home !== null) event.clipboardData?.setData(HOME_TYPE, home);
        return true;
      }
      if (state.selection.kind === "screens") {
        const copied = state.selection.screens.flatMap((file) => {
          const text = state.files.get(file)?.text;
          return text === undefined ? [] : [{ file, text }];
        });
        event.clipboardData?.setData("text/plain", copied.map((each) => each.text).join("\n"));
        // Named as screens, so a paste makes screens of them (`pasteScreens`).
        event.clipboardData?.setData(SCREENS_TYPE, JSON.stringify(copied));
        event.clipboardData?.setData(
          LOOK_TYPE,
          copiedLook(state, copied.map((each) => each.text).join("\n"), null),
        );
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
      if (!copySelection(event, true)) return;
      event.preventDefault();
      const picked = carriedPicked(s());
      if (picked) s().edit(picked.screen, { kind: "remove", nodes: picked.nodes });
    };
    const onPaste = (event: ClipboardEvent) => {
      if (isTyping(event.target) || !s().mayEdit) return;
      const transfer = readTransfer(event.clipboardData);
      event.preventDefault();
      // What is read now; where it goes, in its turn, after the acts pressed before it.
      s().inTurn(async () => {
        // Screens copied on a canvas become screens, whatever is selected.
        const screens = readCopiedScreens(transfer.words[SCREENS_TYPE]);
        const look = readLook(transfer.words[LOOK_TYPE]);
        if (screens) {
          pasteScreens(store, screens, look);
          return;
        }
        // With nothing chosen, what was cut or copied in this design goes home, as one change.
        const home = readHome(transfer.words[HOME_TYPE]);
        const goHome = () => {
          const back = home === null ? null : homeEdits(s(), home);
          if (back !== null && s().edit(back.screen, back.edits)) seeOnceMeasured(back.screen);
          return back !== null;
        };
        if (s().selection.kind === "none" && home !== null && homeEdits(s(), home) !== null) {
          if (!goHome()) s().say("That cannot be put here.");
          return;
        }
        const target = pasteTarget(s().selection, transfer.words["text/html"] ?? "");
        const view = s().view;
        const viewport = s().viewport;
        const middle = {
          x: (viewport.width / 2 - view.x) / view.zoom,
          y: (viewport.height / 2 - view.y) / view.zoom,
        };
        const own = copiedFromSelection(s().selection, transfer.words["text/html"] ?? "");
        // Its own copy, pasted beside what carries it: its copy of the chosen is chosen after.
        const carried = own ? carriedPicked(s()) : null;
        // Beside the chosen, never into it where one pressed in it (an item into an item).
        const chosen = s().selection;
        const beside =
          target !== null && chosen.kind === "nodes" && !chosen.nodes.includes(target.parent)
            ? chosen.nodes
            : [];
        const place = own ? target : await pasteLanding(target, middle, beside);
        // A reader of what arrived (SVG, a page, a Figma frame) takes it first.
        // Its look lands here once, before the ways it may go in part (`lookArrives`).
        const arrived = lookArrives(s(), transfer, place);
        if (offerIncoming(store, { kind: "paste", transfer: arrived, place, at: middle })) return;
        if (!place) {
          s().say("Select a page or an element to paste into.");
          return;
        }
        // Refused where it was to go, what was cut is never lost: it goes back where it was.
        if ((await putIn(place, arrived)) === false && home?.cut === true && goHome()) {
          s().say("That cannot be put there, so it went back where it was.");
          return;
        }
        const made = s().selection;
        if (carried && made.kind === "nodes")
          pickCarried(store, made.screen, made.nodes, carried.depths);
      });
    };

    /**
     * Where what comes from elsewhere lands in the screen it goes into: where the person last
     * pressed in it, else where they look, standing free there as a dropped picture does (or in
     * the gap there, where its parent lays its children out). The selection's place when neither
     * point is on that screen.
     */
    const pasteLanding = async (
      target: IncomingPlace | null,
      middle: Point,
      /** What it goes beside: a press inside one of them is no place for it. */
      beside: ReadonlyArray<NodeId> = [],
    ): Promise<IncomingPlace | null> => {
      if (!target) return null;
      for (const world of [pastesAt, middle]) {
        if (world === null || screenAt(world)?.file !== target.screen) continue;
        const landing = await landingAt(world, "words");
        const tree = treeOf(target.screen);
        // Where one pressed or looks, within what is selected to take it: never beside it.
        if (
          landing?.screen !== target.screen ||
          !tree ||
          !isWithin(tree, landing.parent, target.parent) ||
          beside.some((node) => isWithin(tree, landing.parent, node))
        )
          continue;
        return {
          screen: landing.screen,
          parent: landing.parent,
          index: landing.index,
          ...(landing.free === undefined ? {} : { free: landing.free }),
        };
      }
      return target;
    };

    /** What arrived, put in as it is: a picture as a picture, markup as markup, words as words. */
    // ── Pictures ─────────────────────────────────────────────────────────────────────────────
    /** Pictures picked with nothing selected to take them: the next press puts them in. */
    let heldPictures: ReadonlyArray<File> | null = null;
    const pageWidth = (screen: string) => s().tree(screen)?.head.width ?? DEFAULT_SCREEN_WIDTH;
    /**
     * Several files, several pictures, each its own asset and size (`pictureSize`): one after another
     * in a parent that lays them out, side by side where they stand free.
     */
    const putPictures = async (
      target: IncomingPlace,
      files: ReadonlyArray<File>,
      box?: { readonly width: number; readonly height: number },
    ) => {
      let aside = 0;
      for (const [index, file] of files.entries()) {
        try {
          const video = isVideoFile(file);
          const place = (width: number): IncomingPlace => {
            const at: IncomingPlace = target.free
              ? { ...target, free: { ...target.free, x: target.free.x + aside } }
              : { ...target, index: target.index + index };
            aside += width + PICTURES_APART;
            return at;
          };
          let html: string;
          let at: IncomingPlace;
          if (video) {
            const made = await putVideo(store, file, pageWidth(target.screen), box);
            if (made === null) continue;
            html = made.html;
            at = place(made.width);
          } else {
            const [src, natural] = await Promise.all([s().putAsset(file), naturalSizeOf(file)]);
            const size = pictureSize(natural, pageWidth(target.screen), box);
            html = pictureHtml(src, file.name, size);
            at = place(size.width);
          }
          if (!s().edit(target.screen, landingEdits(at, html))) {
            s().say(video ? "That video cannot be put here." : "That picture cannot be put here.");
          }
        } catch (error: unknown) {
          s().say(failureWords(error, "The picture was not added."));
        }
      }
    };
    /**
     * A picture dropped where things stand free: its middle at the pointer, the whole of it on
     * the page, made smaller where the page (or the frame it stands in, across) has less room.
     * `parent`: the frame's box on the page; null for the page's own ground.
     */
    const dropPicture = async (
      place: IncomingPlace,
      point: NonNullable<IncomingPlace["free"]>,
      parent: Box | null,
      file: File,
    ) => {
      const page = pageOutline(place.screen);
      const natural = await naturalSizeOf(file);
      let size = pictureSize(natural, pageWidth(place.screen));
      if (page) {
        const across = Math.min(page.width, parent?.width ?? page.width);
        const scale = Math.min(1, across / size.width, page.height / size.height);
        size = {
          width: Math.max(1, Math.round(size.width * scale)),
          height: Math.max(1, Math.round(size.height * scale)),
        };
      }
      // Kept on the page: the frame's own place on it moves the page's edges into its terms.
      const within = (at: number, side: number, from: number, of: number | undefined) =>
        of === undefined ? at : Math.min(Math.max(at, -from), Math.max(-from, of - from - side));
      const x = within(
        Math.round(point.x - size.width / 2),
        size.width,
        parent?.x ?? 0,
        page?.width,
      );
      const y = within(
        Math.round(point.y - size.height / 2),
        size.height,
        parent?.y ?? 0,
        page?.height,
      );
      await putPictures({ ...place, free: { ...point, x, y } }, [file], size);
    };
    /** In the middle of what is in view (or of `at`), on the screen there or the nearest in view. */
    const placeMiddle = async (files: ReadonlyArray<File>, at?: Point) => {
      const state = s();
      const { view, viewport, insetLeft, insetRight } = state;
      let point =
        at ??
        toWorld(view, { x: (insetLeft + viewport.width - insetRight) / 2, y: viewport.height / 2 });
      if (!screenAt(point)) {
        const nearest = state.screens
          .flatMap((screen) => screenBox(state, screen) ?? [])
          .toSorted(
            (a, b) =>
              Math.hypot(a.x + a.width / 2 - point.x, a.y + a.height / 2 - point.y) -
              Math.hypot(b.x + b.width / 2 - point.x, b.y + b.height / 2 - point.y),
          )[0];
        if (!nearest) {
          s().say("A picture goes on a page: draw one first.");
          return;
        }
        point = {
          x: Math.min(Math.max(point.x, nearest.x), nearest.x + nearest.width),
          y: Math.min(Math.max(point.y, nearest.y), nearest.y + Math.min(nearest.height, 900)),
        };
      }
      const landing = await landingAt(point, "words");
      if (!landing) return;
      const first = files[0];
      // One picture standing free is fitted into the page and kept on it, as a dropped one (1.9).
      if (files.length === 1 && first && isPictureFile(first) && landing.free) {
        await dropPicture(landing, landing.free, landing.outline, first);
        return;
      }
      const size = pictureSize(
        first ? await naturalSizeOf(first) : null,
        pageWidth(landing.screen),
      );
      // Standing free, its middle is the point.
      await putPictures(
        landing.free
          ? {
              ...landing,
              free: {
                ...landing.free,
                x: landing.free.x - size.width / 2,
                y: landing.free.y - size.height / 2,
              },
            }
          : landing,
        files,
      );
    };
    /** Picked: into the frame or screen selected; else held for the next press (`aimPictures`). */
    const placePicked = (files: ReadonlyArray<File>) => {
      const state = s();
      const aim = aimPictures({
        selection: state.selection,
        holder: (screen, node) => {
          const tree = treeOf(screen);
          const element = tree?.nodes.get(node);
          return tree && element && takesIn(tree, node)
            ? { children: element.children.length }
            : null;
        },
        screenBox: (screen) => screenBox(state, screen),
      });
      if (aim.kind === "into") {
        s().inTurn(() =>
          putPictures({ screen: aim.screen, parent: aim.parent, index: aim.index }, files),
        );
        return;
      }
      if (aim.kind === "middle") {
        s().inTurn(() => placeMiddle(files, aim.at));
        return;
      }
      heldPictures = files;
      const them = oneOrMany(
        files.length,
        "the picture",
        `the ${countWords(files.length, "picture")}`,
      );
      s().say(
        `Drag a box for ${them}, or press: ${oneOrMany(files.length, "it goes", "they go")} in the middle of what you see.`,
      );
    };
    const onPicked = (event: Event) => {
      const files = (event as CustomEvent<ReadonlyArray<File>>).detail;
      if (Array.isArray(files) && files.length > 0) placePicked(files);
    };

    /** What is chosen now is brought into sight once its page tells its boxes anew. */
    const seeOnceMeasured = (screen: string) => {
      const chosen = s().selection;
      const before = s().boxes.get(screen);
      if (chosen.kind !== "nodes" || chosen.screen !== screen) return;
      const off = store.subscribe((state) => {
        if (state.selection !== chosen) return off();
        const boxes = state.boxes.get(screen);
        if (boxes === before || !chosen.nodes.every((node) => boxes?.[node] !== undefined)) return;
        off();
        state.seeChosen();
      });
    };
    const putIn = (target: IncomingPlace, transfer: IncomingTransfer) => {
      const pictures = transfer.files.filter((file) => isPictureFile(file) || isVideoFile(file));
      if (pictures.length > 0) {
        void putPictures(target, pictures);
        return;
      }
      const html = transfer.words["text/html"] ?? "";
      const text = transfer.words["text/plain"] ?? "";
      const markup =
        html.trim() !== ""
          ? cleanPastedHtml(html)
          : text.trim().startsWith("<")
            ? text
            : text.trim() === ""
              ? ""
              : `<p>${escapeText(text.trim()).replace(/\n/gu, "<br />")}</p>`;
      if (markup === "") return;
      // What cannot stand in that parent (a row outside a table) is never put in as what is left
      // of it once a browser reads it: refused, said.
      const into = treeOf(target.screen)?.nodes.get(target.parent)?.tag;
      if (into !== undefined && !standsIn(into, markup)) {
        s().say("That cannot be put here.");
        return Promise.resolve(false);
      }
      // What its look brings into this design goes in with it (`lookArrives`).
      const brought = transfer.brought ?? [];
      // Done once it is in: a paste chooses in what it made after.
      return (async () => {
        const edits = [...landingEdits(target, markup)];
        // Into a layout, what stood free where it was copied takes its place in it (1.14).
        const parent =
          target.free === undefined ? await describeParent(target.screen, target.parent) : null;
        // Only a box that lays things out takes it into its flow (`laysOut`).
        if (parent && laysOut(parent.flows, parent.children.length)) {
          const theme = s().files.get(THEME_FILE)?.text ?? null;
          let text = s().files.get(target.screen)?.text ?? null;
          let made: ReadonlyArray<NodeId> = [];
          for (const edit of edits) {
            const done = text === null ? null : applyEdit(text, edit, theme);
            text = done?.text ?? null;
            made = done?.selection ?? [];
          }
          if (made.length > 0)
            edits.push({
              kind: "style",
              nodes: made,
              set: { position: null, left: null, top: null, right: null, bottom: null },
            });
        }
        const done =
          brought.length === 0
            ? s().edit(target.screen, edits)
            : s().changeDesign({ files: brought, screen: { file: target.screen, edits } }) !== null;
        if (!done) s().say("That cannot be put here.");
        // What was put in is seen: out of sight (pasted beside or onto a thing scrolled away), the
        // view comes just far enough, at its zoom, as for an undo; in sight, nothing moves. Asked
        // once its page has measured it, never by the page's box meanwhile.
        else seeOnceMeasured(target.screen);
        return done;
      })();
    };

    // ── Drops ────────────────────────────────────────────────────────────────────────────────
    const carriesSomething = (event: DragEvent) =>
      event.dataTransfer !== null &&
      [...event.dataTransfer.types].some((type) =>
        ["Files", "text/html", "text/plain", "text/uri-list", COMPONENT_TYPE].includes(type),
      );
    const carriesComponent = (event: DragEvent) =>
      event.dataTransfer !== null && [...event.dataTransfer.types].includes(COMPONENT_TYPE);

    /**
     * What is held over the canvas shows where it would land, as a move's drop is shown: asked
     * of the frame one question at a time, the newest pointer winning.
     */
    let componentAt: { local: Point; carried: LandingKind } | null = null;
    let componentAsking = false;
    /** Something is held over the canvas: let go or taken away, a late answer shows nothing. */
    let carrying = false;
    const seekComponentPlace = async () => {
      if (componentAsking || !componentAt) return;
      componentAsking = true;
      const { local, carried } = componentAt;
      componentAt = null;
      try {
        const landing = await landingAt(worldOf(local), carried);
        if (!carrying) return;
        if (!landing) {
          if (s().drag?.kind === "move") s().setDrag(null);
          return;
        }
        s().setDrag({
          kind: "move",
          screen: landing.screen,
          nodes: [],
          by: { x: 0, y: 0 },
          drop: {
            screen: landing.screen,
            parent: landing.parent,
            index: landing.index,
            line: landing.line,
            outline: landing.outline,
            ...(landing.place === undefined ? {} : { place: landing.place }),
            ...(landing.replaces === undefined ? {} : { replaces: landing.replaces }),
          },
          guides: [],
        });
      } finally {
        componentAsking = false;
        if (componentAt) void seekComponentPlace();
      }
    };

    /** While a component is dragged over the canvas, every frame shows its empty places. */
    let placesShown = false;
    const showPlaces = (all: boolean) => {
      if (placesShown === all) return;
      placesShown = all;
      for (const screen of s().screens)
        s()
          .frame(screen)
          ?.post({ kind: "places", all, nodes: selectedInstances(screen) });
    };
    const onDragOver = (event: DragEvent) => {
      if (!s().mayEdit || !carriesSomething(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      carrying = true;
      const component = carriesComponent(event);
      if (component) showPlaces(true);
      componentAt = {
        local: localOf(event),
        carried: component
          ? "component"
          : [...(event.dataTransfer?.types ?? [])].includes("Files")
            ? "files"
            : "words",
      };
      void seekComponentPlace();
    };
    const onDragLeave = (event: DragEvent) => {
      // Leaving the canvas, not one of its children: the drop it showed goes.
      if (event.relatedTarget instanceof Node && stage.contains(event.relatedTarget)) return;
      carrying = false;
      componentAt = null;
      componentPlaces.clear();
      showPlaces(false);
      const shown = s().drag;
      if (shown?.kind === "move" && shown.nodes.length === 0) s().setDrag(null);
    };
    /** A drop lands in the container under it, as a press there would find it. */
    const onDrop = (event: DragEvent) => {
      if (!s().mayEdit || !carriesSomething(event)) return;
      event.preventDefault();
      carrying = false;
      // Read while the event lasts: the browser empties its transfer after.
      const transfer = readTransfer(event.dataTransfer);
      // A component from the components column lands where its drop showed, and is selected.
      const tag = transfer.words[COMPONENT_TYPE]?.trim();
      if (tag) {
        const shown = s().drag;
        componentAt = null;
        componentPlaces.clear();
        showPlaces(false);
        s().setDrag(null);
        const drop = shown?.kind === "move" && shown.nodes.length === 0 ? shown.drop : null;
        if (!drop || !/^x-[a-z][\w-]*$/u.test(tag)) {
          s().say("Drop the component on a page.");
          return;
        }
        // Into an instance's empty place: the place named; the default place needs no name.
        const named = drop.place ? ` slot="${drop.place.replace(/"/gu, "")}"` : "";
        const html = `<${tag}${named}></${tag}>`;
        const at = worldOf(localOf(event));
        s().inTurn(() =>
          landingAt(at, "component").then((landing) => {
            const edits: ReadonlyArray<ScreenEdit> =
              landing?.free !== undefined && landing.screen === drop.screen
                ? landingEdits(landing, html)
                : [{ kind: "insert", parent: drop.parent, index: drop.index, html }];
            if (!s().edit(drop.screen, edits)) s().say("The component cannot go there.");
          }),
        );
        return;
      }
      // What was shown while it was held goes; where it lands is asked once more, at the drop.
      componentAt = null;
      componentPlaces.clear();
      const shown = s().drag;
      if (shown?.kind === "move" && shown.nodes.length === 0) s().setDrag(null);
      const local = localOf(event);
      const world = worldOf(local);
      if (!screenAt(world)) {
        const arrived = lookArrives(s(), transfer, null);
        if (!offerIncoming(store, { kind: "drop", transfer: arrived, place: null, at: world })) {
          s().say("Drop it on a page.");
        }
        return;
      }
      const picture = transfer.files.find(isPictureFile);
      s().inTurn(() =>
        landingAt(world, transfer.files.length > 0 ? "files" : "words").then((landing) => {
          if (!landing) return;
          if (landing.replaces !== undefined && picture) {
            replacePicture(landing.screen, landing.replaces, picture);
            return;
          }
          const place: IncomingPlace = {
            screen: landing.screen,
            parent: landing.parent,
            // Dropped on a picture it cannot replace (a font, a drawing): after that picture.
            index: landing.replaces === undefined ? landing.index : landing.index + 1,
            ...(landing.free === undefined ? {} : { free: landing.free }),
          };
          const arrived = lookArrives(s(), transfer, place);
          if (offerIncoming(store, { kind: "drop", transfer: arrived, place, at: world })) return;
          const pictures = transfer.files.filter(isPictureFile);
          if (pictures.length === 1 && place.free !== undefined) {
            void dropPicture(place, place.free, landing.outline, pictures[0]!);
            return;
          }
          putIn(place, arrived);
        }),
      );
    };

    /** A photo dropped on a picture takes its place: the same element, the new file. */
    const replacePicture = (screen: string, node: NodeId, picture: File) => {
      void s()
        .putAsset(picture)
        .then((file) => {
          const named = picture.name
            .replace(/\.[^.]+$/u, "")
            .replace(/[-_]+/gu, " ")
            .trim();
          const done = s().edit(screen, [
            { kind: "attribute", nodes: [node], name: "src", value: file },
            { kind: "attribute", nodes: [node], name: "srcset", value: null },
            // The old picture's description says nothing of the new one.
            {
              kind: "attribute",
              nodes: [node],
              name: "alt",
              value: named === "image" ? "" : named,
            },
          ]);
          if (!done) s().say("That picture cannot be replaced.");
        })
        .catch((error: unknown) => s().say(failureWords(error, "The picture was not added.")));
    };

    /** Whether the markup that arrived is the canvas's own copy of the selected itself. */
    const copiedFromSelection = (selection: CanvasSelection, pasted: string) => {
      if (selection.kind !== "nodes") return false;
      const tree = treeOf(selection.screen);
      const text = s().files.get(selection.screen)?.text;
      return (
        tree !== null &&
        text !== undefined &&
        pasted.trim() ===
          selection.nodes
            .map((each) => nodeSource(text, tree, carrierOf(tree, each).carrier).trim())
            .join("\n")
      );
    };
    const pasteTarget = (
      selection: CanvasSelection,
      /** The markup that arrived, when it is the canvas's own copy. */
      pasted: string,
    ): { screen: string; parent: NodeId; index: number } | null => {
      if (selection.kind === "nodes") {
        const tree = treeOf(selection.screen);
        const last = selection.nodes.at(-1)!;
        const node = tree?.nodes.get(last);
        if (!tree || !node) return null;
        // What was copied from the selected itself is its copy: beside it, never inside it (a
        // shape pasted into itself stands at twice its place).
        const own = copiedFromSelection(selection, pasted);
        // Into the selected when it takes things in (a section, a frame), as its last; beside a
        // text, a picture or a drawn shape, after it. Beside it, too, what cannot stand in it (an
        // item onto an item, a row onto a cell).
        if (!own && takesIn(tree, last) && standsIn(node.tag, pasted)) {
          return { screen: selection.screen, parent: last, index: node.children.length };
        }
        // Beside it is beside what carries it (a row round its link): never a second link in it.
        const beside = carrierOf(tree, last).carrier;
        const parent = tree.nodes.get(beside)?.parent ?? tree.body;
        return {
          screen: selection.screen,
          parent,
          index: (tree.nodes.get(parent)?.children.indexOf(beside) ?? -1) + 1,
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

    // A right press selects what lies under it, as a press does, and opens the menu there.
    const onContextMenu = (event: MouseEvent) => {
      // A design handed on has no menu of ours: the browser's own stays.
      if (opens || (event.target as Element).closest("[data-canvas-chrome]")) return;
      event.preventDefault();
      // A finger's hold: the menu is opened once, by the system or by the hold, and the finger
      // lifting is no tap.
      clearTimeout(holdTimer);
      if (liftTaken) return;
      if (fingers.size > 0) {
        gesture = null;
        liftTaken = true;
      }
      openMenuAt(event);
    };
    const openMenuAt = (event: {
      readonly target: EventTarget | null;
      readonly clientX: number;
      readonly clientY: number;
    }) => {
      const local = localOf(event);
      const open = () => s().setMenu({ kind: "context", at: local });
      const title = (event.target as Element)
        .closest("[data-screen-title]")
        ?.getAttribute("data-screen-title");
      if (title) {
        const selection = s().selection;
        if (!(selection.kind === "screens" && selection.screens.includes(title))) {
          s().select({ kind: "screens", screens: [title] });
        }
        open();
        return;
      }
      const world = worldOf(local);
      const at = screenAt(world);
      const tree = at ? treeOf(at.file) : null;
      if (!at || !tree) {
        s().select(NOTHING_SELECTED);
        open();
        return;
      }
      const point = inScreen(at.file, world);
      void s()
        .hitAt(at.file, point)
        .then((chain) => {
          if (chain === null) return;
          const selection = s().selection;
          // The words under the press, for "Edit the words": a line inside a use of a component,
          // else the outermost element that holds nothing but words.
          const deepest = chain.at(-1);
          const use =
            deepest?.inner !== undefined &&
            partNameOf(tree.nodes.get(deepest.node)?.tag ?? "") !== null
              ? innerLine(s(), at.file, deepest.node, deepest.inner.node)
              : null;
          const line =
            use !== null
              ? innerElement(s(), at.file, use)?.writable
                ? use
                : null
              : (chain.find((entry) => holdsWords(tree, entry.node))?.node ?? null);
          const words = line === null || !s().mayEdit ? undefined : { screen: at.file, node: line };
          const open = () =>
            s().setMenu({ kind: "context", at: local, ...(words === undefined ? {} : { words }) });
          // Inside a use, a right press stays inside it, as a press does.
          const inside =
            use !== null &&
            selection.kind === "nodes" &&
            selection.nodes.some((each) => each.startsWith(`${deepest!.node}/`));
          if (inside) {
            s().select({ kind: "nodes", screen: at.file, nodes: [use] });
            open();
            return;
          }
          const kept =
            selection.kind === "nodes" &&
            selection.screen === at.file &&
            chain.some((entry) => selection.nodes.includes(entry.node));
          if (!kept) {
            const node = pickNode({
              chain: pressable(chain, tree, at.box),
              selection,
              screen: at.file,
              tree,
              mode: "outer",
            });
            s().select(
              node
                ? { kind: "nodes", screen: at.file, nodes: [node] }
                : { kind: "screens", screens: [at.file] },
            );
          }
          open();
        });
    };

    stage.addEventListener("contextmenu", onContextMenu);
    // A lift the canvas took (`liftTaken`) brings no press of the mouse's after it, which would
    // close the menu a hold opened or press the card under a double tap.
    const onTouchEnd = (event: TouchEvent) => {
      if (liftTaken) event.preventDefault();
    };
    stage.addEventListener("touchend", onTouchEnd, { passive: false });
    stage.addEventListener("dragover", onDragOver);
    stage.addEventListener("dragleave", onDragLeave);
    stage.addEventListener("drop", onDrop);
    stage.addEventListener("pointerdown", onPointerDown);
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerup", onPointerUp);
    stage.addEventListener("pointercancel", onPointerUp);
    stage.addEventListener("wheel", onWheel, { passive: false });
    room.addEventListener("wheel", keepPinch, { passive: false });
    room.addEventListener("gesturestart", keepGesture);
    room.addEventListener("gesturechange", keepGesture);
    const letAppSize = holdAppSize();
    stage.addEventListener("gesturestart", onGestureStart);
    stage.addEventListener("gesturechange", onGestureChange);
    stage.addEventListener("keydown", onKeyDown);
    const giveTextKeys = keysToOpenText(store, stage);
    stage.addEventListener(PICTURES_PICKED, onPicked);
    document.addEventListener("keydown", onRoomKeyDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("focusin", onFocusAnywhere, true);
    document.addEventListener("pointerdown", onPressAnywhere, true);
    room.addEventListener("keydown", onRoomKeyCapture, true);
    const giveKeysBack = takeKeys(
      room,
      (event) =>
        // On the canvas itself (or nowhere, while it is in hand) no shortcut is the app's: ⌘B,
        // ⌘I, ⌘U on a text never open the app's menu or its Usage page, whatever they do here.
        ((event.target === stage || focusNowhere(event.target)) && withModifier(event)) ||
        ((event.target === stage || canvasHears(stage, event)) &&
          !(event.code === "Tab" && s().selection.kind === "none") &&
          actOfKey(event) !== null),
      () => inHand,
    );
    const letStageGo = holdStage(store, stage);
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
      unshowPlaces();
      unLetGo();
      clearTimeout(holdTimer);
      if (edging) cancelAnimationFrame(edging.frame);
      stage.removeEventListener("contextmenu", onContextMenu);
      stage.removeEventListener("touchend", onTouchEnd);
      stage.removeEventListener("dragover", onDragOver);
      stage.removeEventListener("dragleave", onDragLeave);
      stage.removeEventListener("drop", onDrop);
      stage.removeEventListener("pointerdown", onPointerDown);
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerup", onPointerUp);
      stage.removeEventListener("pointercancel", onPointerUp);
      stage.removeEventListener("wheel", onWheel);
      room.removeEventListener("wheel", keepPinch);
      room.removeEventListener("gesturestart", keepGesture);
      room.removeEventListener("gesturechange", keepGesture);
      letAppSize();
      stage.removeEventListener("gesturestart", onGestureStart);
      stage.removeEventListener("gesturechange", onGestureChange);
      stage.removeEventListener("keydown", onKeyDown);
      giveTextKeys();
      stage.removeEventListener(PICTURES_PICKED, onPicked);
      document.removeEventListener("keydown", onRoomKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("focusin", onFocusAnywhere, true);
      document.removeEventListener("pointerdown", onPressAnywhere, true);
      popupGone?.disconnect();
      room.removeEventListener("keydown", onRoomKeyCapture, true);
      giveKeysBack();
      letStageGo();
      stage.removeEventListener("keyup", onKeyUp);
      stage.removeEventListener("blur", onBlur);
      stage.removeEventListener("copy", onCopy);
      stage.removeEventListener("cut", onCut);
      stage.removeEventListener("paste", onPaste);
      stage.removeEventListener("pointerleave", onLeave);
    };
  }, [stage, store, asks, finds, opens, acts, nudge, setOpacity]);

  // A canvas coming into view (its tab, a new design, back to it, a page load) has the keys,
  // unless the person is at work elsewhere.
  useEffect(() => {
    if (stage && takesKeysOnArrival(stage)) stage.focus({ preventScroll: true });
  }, [stage]);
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
  // Only the sides it changed: a side drag leaves the other length as the file had it.
  const set: Record<string, string> = {};
  if (Math.round(box.width) !== Math.round(gesture.start.width)) set.width = px(box.width);
  if (Math.round(box.height) !== Math.round(gesture.start.height)) set.height = px(box.height);
  const look = gesture.looks[0];
  // K scales what makes its look along with its size: type, padding, gap, corners and edges.
  if (gesture.scale && look && gesture.start.width > 0) {
    Object.assign(set, scaledLengths(look, box.width / gesture.start.width));
  }
  if (look && (look.position === "absolute" || look.position === "fixed")) {
    const parent = look.parent?.box ?? { x: 0, y: 0 };
    if (box.x !== gesture.start.x) set.left = px(box.x - parent.x);
    if (box.y !== gesture.start.y) set.top = px(box.y - parent.y);
  }
  return set;
}

/** The most elements inside one that K scales with it. */
const SCALED_INSIDE_MAX = 400;

/** Every element inside the selected ones, in reading order. */
function insideOf(tree: ScreenTree, nodes: ReadonlyArray<NodeId>): NodeId[] {
  const out: NodeId[] = [];
  const visit = (id: NodeId) => {
    for (const child of tree.nodes.get(id)?.children ?? []) {
      if (out.length >= SCALED_INSIDE_MAX) return;
      out.push(child);
      visit(child);
    }
  };
  for (const node of nodes) visit(node);
  return out;
}

/**
 * A length scaled by `ratio`, as its file sets it: a variable stays one, in a `calc()` that says
 * how much of it (`calc(var(--spacing) * 8)` → `calc(var(--spacing) * 12)`); any other is pixels.
 */
const scaledLength = (computed: number, declared: string | undefined, ratio: number) => {
  const round = (value: number) => Math.round(value * 1000) / 1000;
  if (declared !== undefined && declared.includes("var(")) {
    const times = /^calc\(\s*(var\(--[\w-]+\))\s*\*\s*(-?[\d.]+)\s*\)$/u.exec(declared.trim());
    if (times) return `calc(${times[1]} * ${String(round(Number(times[2]) * ratio))})`;
    return `calc(${declared.trim()} * ${String(round(ratio))})`;
  }
  return px(computed * ratio);
};

/**
 * An element's own lengths scaled by `ratio`, written as a designer would: one value for four
 * equal sides or corners, one gap for both; a pill's full round stays full; a variable stays
 * one. `ownOnly`: only what the element sets itself (one inside a scaled element: what it
 * inherits scales with its parent), its width and height too.
 */
function scaledLengths(look: NodeLook, ratio: number, ownOnly = false): Record<string, string> {
  const read = (name: string) => Number.parseFloat(look.style[name] ?? "");
  const declared = (name: string) => look.declared[name];
  const out: Record<string, string> = {};
  const put = (name: string, value: number, from: ReadonlyArray<string> = [name]) => {
    if (!Number.isFinite(value) || value === 0) return;
    if (ownOnly && from.every((each) => declared(each) === undefined)) return;
    // A share of the parent (`100%`), or `auto`, follows the parent: no length of its own.
    if (/%|auto|content|fr\b/u.test(declared(from[0]!) ?? "")) return;
    // A line height the text size brings is a share of that size: it follows it already.
    if (name === "line-height" && /line-height|tw-leading/u.test(declared(name) ?? "")) return;
    out[name] = scaledLength(value, declared(from[0]!), ratio);
  };
  for (const name of ["font-size", "line-height", "letter-spacing"]) put(name, read(name));
  if (ownOnly) for (const name of ["width", "height"]) put(name, read(name));
  const four = (names: ReadonlyArray<string>, together: string, cap = Infinity) => {
    const values = names.map(read);
    if (values.some((value) => value >= cap)) return;
    const same =
      values.every((value) => value === values[0]) &&
      names.every((name) => declared(name) === declared(names[0]!));
    if (same) put(together, values[0]!, names);
    else names.forEach((name, index) => put(name, values[index]!));
  };
  four(["padding-top", "padding-right", "padding-bottom", "padding-left"], "padding");
  four(["row-gap", "column-gap"], "gap");
  // A radius past any box's half is a pill's: it stays round at any size.
  four(
    [
      "border-top-left-radius",
      "border-top-right-radius",
      "border-bottom-right-radius",
      "border-bottom-left-radius",
    ],
    "border-radius",
    999,
  );
  four(
    ["border-top-width", "border-right-width", "border-bottom-width", "border-left-width"],
    "border-width",
  );
  return out;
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
