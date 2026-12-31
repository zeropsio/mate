/**
 * The one owner of what is on a design's canvas: the view, the tool, what is selected and hovered,
 * the drag under way, the files as shown (the source's, with the person's own edits not yet
 * confirmed laid over them) and undo. The canvas, the layers, the inspector and the panel read it
 * with narrow selectors (`useDesignSession`); nothing else holds a copy.
 *
 * Writes are optimistic: an edit shows at once and is written behind. A write names the revision
 * it was made from; a stale one comes back `conflict` with the files as they stand, and the same
 * edit is made again on them, following its elements. An element that is gone drops the edit, and
 * the notice says so. Undo takes back everybody's changes, newest first, and only the change: when
 * what it changed was changed since, it refuses rather than overwrite the newer words.
 */
import { createContext, createElement, useContext, useMemo, type ReactNode } from "react";
import { createStore, useStore, type StoreApi } from "zustand";

import { twinsOf, withTwinWords } from "./canvas/twins";
import { picturesComing } from "./canvas/picturesComing";
import { standInFor } from "./photo/photoFile.logic";
import { useShallow } from "zustand/react/shallow";

import type {
  AppliedEdit,
  Box,
  DesignAppWrites,
  DesignManifest,
  DesignText,
  NodeId,
  Point,
  RowSpot,
  ScreenEdit,
  ScreenNode,
  ScreenTree,
} from "@t3tools/shared/design/model";
import { toldAlready } from "@t3tools/shared/design/model";

import type { CanvasCardSide } from "./canvas/cards";
import type { Corner, HeldRadius, ResizeHandle } from "./canvas/geometry";

import {
  canvasesNamed,
  MANIFEST_FILE,
  PARTS_FOLDER,
  THEME_FILE,
  keepStanding,
  layDesign,
  LINE_GAP,
  rowArrivals,
  versionRows,
  designFileKind,
  leastHeight,
  readManifest,
  screensOnPage,
  writeManifest,
  besideIn,
  freeName,
} from "@t3tools/shared/design/format";
import { applyEdit } from "@t3tools/shared/design/edit";
import { hugsWords, looseThingOf } from "@t3tools/shared/design/loose";
import { chosenAround } from "@t3tools/shared/design/tokens";
import { editOps, type IdsApart } from "@t3tools/shared/design/editOps";
import {
  pageNow,
  canvasSeatOf,
  fileOps,
  type Id,
  type IdMap,
  type IdText,
  later,
  meaningOf,
  type Op,
  type OpStep,
  undoOf,
} from "@t3tools/shared/design/ops";
import { joinFile } from "@t3tools/shared/design/join";
import { fileWords, titledCard, type PartHeading } from "@t3tools/shared/design/naming";
import { cardEdits } from "@t3tools/shared/design/props";
import {
  carriedSource,
  elementOrder,
  followNodes,
  readScreen,
  readScreenSource,
  type ScreenSource,
} from "@t3tools/shared/design/tree";
import { agoWords } from "@t3tools/shared/timeWords";

import { prefersReducedMotion } from "~/lib/reducedMotion";

import { firstPageView, nothingDrawn } from "./canvas/firstSheet";
import { lighterPicture } from "./io/lighterPicture";
import { freeScreenFile } from "./screenFiles";
import { pagesUsing } from "./system/variables.logic";
import { keptViewOpens, READ_ZOOM, viewCause, viewMove, type ViewOwner } from "./canvas/viewOwner";
import { innerEdits } from "./canvas/instanceSets";
import { looseFollow } from "./canvas/loosePages";
import { textEnds } from "./canvas/textEnds";
import { choiceOnCanvas, viewToSee } from "./canvas/undoSight";
import { lastMeasured, measuredFor } from "./pageHeights";
import { screenNameIn } from "./screenName";
import type {
  FromFrame,
  HandedPicture,
  HitNode,
  NodeLook,
  SeenBox,
  ToFrame,
  WalkStep,
} from "./frame/protocol";
import { joinedPathNow } from "./paint/joinedLoader";
import { madeMeanwhileLine, names } from "./people/clashLines";
import { ownWork, type WorkTaken } from "./people/ownWork";
import { matesHands, type MateHandsHere } from "./people/matesHands";
import {
  type Heard,
  noticeGone,
  type Say,
  sayOnce,
  type ToldLine,
  type ToldRange,
  toldLinesAfter,
} from "./people/toldOnce";
import { whoWrote, writerOfText } from "./people/whoWrote";
import type { MakingBox } from "~/zerops/made/madeStanding";
import type { DesignEdit, DesignHand, DesignLibrary, DesignSource, PagesWriting } from "./source";
import { pageSoFar } from "@t3tools/shared/design/pageSoFar";
import { pictureOver } from "./pictureOver";
import type { Piece } from "./stage/closePiece";
import type { RoomView } from "~/zerops/designs/designRoom";

import { holdsStep, letGoStep } from "@t3tools/shared/design/holds";
import {
  foldFile,
  linesFrom,
  followAcross,
  keptBuiltOn,
  joinedStep,
  setsValuesOnly,
  stampKey,
  stepsToFold,
  type PendingStep,
  type StepStamp,
  broughtBack,
  heardGoesAt as heardWhile,
  overText,
  thingsLetGo,
  underText,
  type BroughtThing,
  type KnownSteps,
  type LastHeld,
} from "./ownSteps";

// ── Shape ──────────────────────────────────────────────────────────────────────────────────────

/** A point on the canvas is `view.x + world.x * view.zoom` on screen. */
export interface CanvasView {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/**
 * Where a person looked, to be opened at again: the canvas page, and the page of the design in the
 * middle of their room with the point in it and the zoom (`RoomView`), never a point of the whole
 * canvas, which moves as the pages' heights come in.
 */
export interface LookedView {
  readonly page: string | null;
  readonly look: RoomView;
  /**
   * The view itself as it was left: the canvas stands there from its first frame, before its pages
   * are read, so a move made meanwhile is a move from there.
   */
  readonly view?: CanvasView;
}

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 64;

export type CanvasTool =
  | "move"
  | "scale"
  | "hand"
  | "rectangle"
  | "ellipse"
  | "polygon"
  | "star"
  | "frame"
  | "text"
  | "note"
  | "marker"
  | "pen"
  | "zoom";

export type CanvasSelection =
  | { readonly kind: "none" }
  | { readonly kind: "screens"; readonly screens: ReadonlyArray<string> }
  | {
      readonly kind: "nodes";
      readonly screen: string;
      readonly nodes: ReadonlyArray<NodeId>;
      /**
       * What is chosen with them on other pages (⇧ on the canvas, ⇧ or ⌘ in Layers): it is
       * framed, and a change of look made to the chosen is made to these too, in the same step.
       * The page in hand (`screen`) is the one the properties read.
       */
      readonly also?: ReadonlyArray<ChosenOnPage>;
    };

/** Elements chosen on one page. */
export interface ChosenOnPage {
  readonly screen: string;
  readonly nodes: ReadonlyArray<NodeId>;
}

/**
 * The selection with `node` of `screen` added, or taken out when it is chosen already: on the page
 * in hand among its nodes, on another page among what is chosen there with them.
 */
export function toggledAcrossPages(
  selection: CanvasSelection,
  screen: string,
  node: NodeId,
): CanvasSelection {
  if (selection.kind !== "nodes") return { kind: "nodes", screen, nodes: [node] };
  const toggle = (nodes: ReadonlyArray<NodeId>) =>
    nodes.includes(node) ? nodes.filter((each) => each !== node) : [...nodes, node];
  if (selection.screen === screen) {
    const nodes = toggle(selection.nodes);
    if (nodes.length > 0) return { ...selection, nodes };
    const [next, ...rest] = selection.also ?? [];
    return next === undefined
      ? NOTHING_SELECTED
      : {
          kind: "nodes",
          screen: next.screen,
          nodes: next.nodes,
          ...(rest.length > 0 ? { also: rest } : {}),
        };
  }
  const also = selection.also ?? [];
  const here = also.find((each) => each.screen === screen);
  const changed = here
    ? also.flatMap((each) =>
        each.screen !== screen
          ? [each]
          : toggle(each.nodes).length > 0
            ? [{ screen, nodes: toggle(each.nodes) }]
            : [],
      )
    : [...also, { screen, nodes: [node] }];
  return {
    kind: "nodes",
    screen: selection.screen,
    nodes: selection.nodes,
    ...(changed.length > 0 ? { also: changed } : {}),
  };
}

export const NOTHING_SELECTED: CanvasSelection = { kind: "none" };

/**
 * What the canvas's left bar opens under it: the three pages of what the design holds, and its
 * history, which stands over every state it shows (`history/HistoryCard.tsx`).
 */
export const COLUMN_PAGES = ["layers", "components", "variables", "history"] as const;
export type ColumnPage = (typeof COLUMN_PAGES)[number];

/** A file's new text made from its current one, within a change of several files. */
export interface FileChange {
  readonly file: string;
  /** null deletes it; undefined: it cannot be made from what stands now, and nothing is changed. */
  readonly apply: (text: string | null) => string | null | undefined;
  /** What the person is told when it cannot be made, now or once somebody else wrote first. */
  readonly refused: string;
}

export interface CanvasHover {
  readonly screen: string;
  /** null: the screen itself, over its title or its ground. */
  readonly node: NodeId | null;
  readonly box: Box | null;
}

/**
 * What this person's hand changes now (`preview`'s values dragged or scrubbed, an arrow's
 * presses), each element's values in `nodes`' order, at `at` on this page's clock; `ended`: let go
 * into a change (`kept`) or broken off (`dropped`), said a moment before it goes.
 */
export interface HandLook {
  readonly screen: string;
  readonly nodes: ReadonlyArray<NodeId>;
  readonly values: ReadonlyArray<Readonly<Record<string, string | null>>>;
  readonly at: number;
  /** Dragged or scrubbed: the others pass through the values between; pressed: one step each. */
  readonly eased: boolean;
  readonly ended: "kept" | "dropped" | null;
}

/**
 * The value of a theme's variable this person drags now (`previewToken`), for the others in the
 * room to see on their pages while it goes; `ended`: let go into a change, or broken off.
 */
export interface HandTone {
  readonly name: string;
  /** The theme it is a value of; null: the theme every page stands in without one. */
  readonly theme: string | null;
  readonly value: string;
  readonly ended: "kept" | "dropped" | null;
}

/** A variable's value another person drags, as their room says it (`DesignSession.hearTone`). */
export interface HeardTone {
  readonly name: string;
  readonly theme: string | null;
  readonly value: string;
  /** Let go into a change: it stands until the page holding that change is drawn. */
  readonly kept: boolean;
}

/** What a hand is doing right now; world coordinates. */
export type CanvasDrag =
  | { readonly kind: "pan" }
  | { readonly kind: "marquee"; readonly from: Point; readonly to: Point }
  | {
      readonly kind: "move";
      readonly screen: string;
      readonly nodes: ReadonlyArray<NodeId>;
      readonly by: Point;
      /**
       * Where it lands on release: a parent in a screen (another parent, another screen too) and
       * a gap among its children. Within its own parent its siblings make room and no line is
       * drawn; elsewhere `outline` is the parent's box and `line` the gap, in that screen's pixels.
       */
      readonly drop: {
        readonly screen: string;
        readonly parent: NodeId;
        readonly index: number;
        readonly line: Box | null;
        readonly outline: Box | null;
        /** Dropped on a component's empty place: that place's name (`""`: the default). */
        readonly place?: string;
        /** What is held takes this element's place (a photo over a picture): said beside it. */
        readonly replaces?: NodeId;
      } | null;
      /** Snapping and distance guides, in the screen's own pixels. */
      readonly guides: ReadonlyArray<CanvasGuide>;
    }
  | {
      readonly kind: "resize";
      readonly screen: string;
      readonly nodes: ReadonlyArray<NodeId>;
      readonly box: Box;
      /** The corner or edge in hand: its size figure stands beside it, where the pointer is. */
      readonly handle: ResizeHandle;
      /** The edges and sizes it snapped to, in the screen's own pixels. */
      readonly guides: ReadonlyArray<CanvasGuide>;
      /** A loose thing: its page is drawn at the box while it is pulled. */
      readonly loose?: true;
    }
  | { readonly kind: "screens"; readonly screens: ReadonlyArray<string>; readonly by: Point }
  /**
   * A corner's handle pulled: the radius it gives now, `alone` for that corner only (⌥), and the
   * pointer, in the world's pixels: the value stands beside it.
   */
  | {
      readonly kind: "corner";
      readonly screen: string;
      readonly node: NodeId;
      readonly corner: Corner;
      readonly radius: HeldRadius;
      readonly alone: boolean;
      readonly at: Point;
    }
  /** A thing turned by hand: its turn now, in degrees, and the pointer, in the world's pixels. */
  | {
      readonly kind: "turn";
      readonly screen: string;
      readonly node: NodeId;
      readonly angle: number;
      readonly at: Point;
    }
  /** A row's, a column's or a grid's gap pulled on the canvas: its value now, by the pointer. */
  | {
      readonly kind: "gap";
      readonly screen: string;
      readonly node: NodeId;
      readonly value: number;
      /** The pointer, in the world's pixels: the value stands beside it. */
      readonly at: Point;
    }
  | {
      readonly kind: "draw";
      readonly tool: CanvasTool;
      readonly from: Point;
      readonly to: Point;
      /** Drawn in a layout, where it will stand in it: the gap's line and the layout's box. */
      readonly joins?: { readonly line: Box; readonly outline: Box };
    }
  /** A line under the Marker, in the world's pixels, until its note holds it (`drawMark`). */
  | { readonly kind: "marker"; readonly points: ReadonlyArray<Point> }
  /**
   * A path being drawn with the pen, or one of the screen's paths whose points are being moved
   * (`editing` its node); points in the screen's own pixels.
   */
  | {
      readonly kind: "pen";
      readonly screen: string;
      readonly points: ReadonlyArray<PenPoint>;
      readonly closed: boolean;
      /** Where the next point would go, for the line to it. */
      readonly hover: Point | null;
      readonly editing: NodeId | null;
    }
  /**
   * A prototype link pulled from an element to another screen: the pointer's place in the world,
   * and the screen it would lead to, if a drop there makes one.
   */
  | {
      readonly kind: "link";
      readonly screen: string;
      readonly node: NodeId;
      readonly to: Point;
      readonly over: string | null;
    };

/** A point of a pen path with its curve handles, absolute in the screen's pixels. */
export interface PenPoint {
  readonly x: number;
  readonly y: number;
  readonly in: Point | null;
  readonly out: Point | null;
}

export interface CanvasGuide {
  readonly from: Point;
  readonly to: Point;
  /** A distance in pixels shown at its middle; null for an alignment line. */
  readonly label: string | null;
}

/** One change of the design's files, as undo takes it back. */
export interface DesignChange {
  readonly id: number;
  /** "You", a hand's name, or null when nobody known made it. */
  readonly by: string | null;
  readonly at: number;
  /** The text field it was typed in (`EditingText.id`): what one typing saves is one step. */
  readonly typing?: number;
  /**
   * The act it is one of: a hold of a key, named at its press (`hold:3`), whatever lands meanwhile
   * and however long; or the same look set again on the same things (`lookRun`), each soon after
   * the last (a value scrubbed).
   */
  readonly run?: string;
  /**
   * What was selected before it, named in its files' texts before it: taking it back brings that
   * back. A step taken back holds what was selected when it was, so redo brings that back.
   */
  readonly chosen?: CanvasSelection;
  /**
   * The pages `chosen` was named in, as the canvas showed them: taken back after others drew on
   * them, what is chosen follows its elements by their ids (`followChoice`).
   */
  readonly chosenOn?: ReadonlyMap<string, DesignText>;
  /**
   * The change it takes back or makes again, as it was first made: whose it was and when. The
   * history names a step by this on both sides of the present.
   */
  readonly was?: Pick<DesignChange, "by" | "at" | "agent" | "who">;
  /** Whose hands made it, as the source says (a running turn's Mate, a save's people); absent: unknown. */
  readonly who?: DesignText["who"];
  /**
   * Found on disk with nobody writing it through the Mate's server and no hand named: the Mate's
   * own agent made it (`DesignText.by`), which the host knows by name.
   */
  readonly agent?: true;
  readonly files: ReadonlyArray<{
    readonly file: string;
    readonly before: string | null;
    readonly after: string | null;
  }>;
  /**
   * The person's own change as this canvas's steps (SAVES-OPS.md): what an undo of it names.
   * Absent for anybody else's, which no undo here takes back.
   */
  readonly steps?: ReadonlyArray<StepStamp>;
}

export interface DesignNotice {
  readonly id: number;
  readonly text: string;
  /** Work under way it says (a page being read): it stands, with its spinner, until that ends. */
  readonly working?: boolean;
  /** The person's own change it tells of, by its id: the notice carries an Undo that takes it back. */
  readonly takesBack?: number;
  /** How long it stands, in ms, where not as long as any notice (`toldOnce`'s line of a taking). */
  readonly lasts?: number;
}

/** A frame as the session talks to it; the canvas registers each screen's. */
/** A hand on the screen it works on now. */
export type PlacedHand = DesignHand & { readonly screen: string };

/** Somebody else's change to a screen, walked by the frame: where it landed and when. */
export interface FrameWalk {
  /** False with less motion: one still mark where the change ends. */
  readonly animated: boolean;
  readonly steps: ReadonlyArray<WalkStep>;
  /** The hand whose change it walks, as its change was sent to the frame; absent: its writer's. */
  readonly hand?: string;
}

/** A walk as the session tells it: `beside` another page its writer's same write made. */
export interface ToldWalk extends FrameWalk {
  readonly beside: boolean;
}

/**
 * Walks this close after the one its writer's hand began are of the same write (a desktop page
 * and its phone twin written together): they draw in side by side, the hand on the first.
 */
const WRITTEN_TOGETHER_MS = 1_000;
/** The longest a page a hand wrote is kept live for its walk, should its frame never tell one. */
const DRAWN_IN_HELD_MS = 30_000;
/** A page kept live for its walk stays a moment after, as its writer's hand rests there. */
const DRAWN_IN_REST_MS = 1_000;

/**
 * While an agent works, a screen laid for the first time stands under the rows above it as if each
 * were this many times its width tall: a page still being written grows into that room.
 */
const WORKING_ROOM = 2;

/**
 * While an agent works, what stands keeps its place (`was`): nothing moves because a page above it
 * grew. A screen not shown yet takes its new place. Only where one, as tall as it now is, would lie
 * on another or on its name do all take their new places, in one glide.
 */
function standingStill(
  fresh: ReadonlyMap<string, Box>,
  was: ReadonlyMap<string, Box>,
  heights: ReadonlyMap<string, number>,
): ReadonlyMap<string, Box> {
  const kept = new Map<string, Box>();
  for (const [file, box] of fresh) {
    const at = was.get(file);
    kept.set(file, at === undefined ? box : { ...box, x: at.x, y: at.y });
  }
  // Each with the room under it its name above the next needs, as the rows leave it.
  const tall = [...kept].map(([file, box]) => ({
    ...box,
    height: Math.max(box.height, heights.get(file) ?? 0) + LINE_GAP,
  }));
  for (const [index, a] of tall.entries())
    for (const b of tall.slice(index + 1))
      if (
        a.x < b.x + b.width &&
        b.x < a.x + a.width &&
        a.y < b.y + b.height &&
        b.y < a.y + a.height
      )
        return fresh;
  return kept;
}

/** When a walk's last step is drawn in, from its start. */
const walkLength = (walk: FrameWalk): number => {
  const last = walk.steps.at(-1);
  return last ? last.at + last.span : 0;
};

/** How often a picture of a page being written is drawn anew, at most. */
const PICTURE_EVERY_MS = 400;
/** How long a picture whose call wrote its file waits for that file before it goes. */
const PICTURE_ENDED_WAITS_MS = 5_000;
/** No page being written: what a source that tells none reads as. */
const NO_PAGES = new Map<string, never>();
/** A new page's head with an empty body, once its body has begun: a picture before its first element. */
const shellOf = (text: string): string | null => {
  const body = /<body\b[^>]*>/iu.exec(text);
  return body === null ? null : `${text.slice(0, body.index + body[0].length)}</body>`;
};

/** The pages drawn in at a canvas's first read, in this window, by design, file and text. */
const drawnAtFirst = new Set<string>();
/** Whether this page, as `revision` names its text, is drawn in at a first read now: once a window. */
const drawnHereOnce = (path: string, file: string, revision: string): boolean => {
  const key = `${path}\u0000${file}\u0000${revision}`;
  if (drawnAtFirst.has(key)) return false;
  drawnAtFirst.add(key);
  return true;
};

/** A new page's text with nothing in its body yet: its frame opens on it and draws the page in. */
const emptyPage = (text: string): string | null => {
  const body = /<body\b[^>]*>/iu.exec(text);
  if (!body) return null;
  const end = text.search(/<\/body>/iu);
  return text.slice(0, body.index + body[0].length) + (end < 0 ? "" : text.slice(end));
};

export interface FramePort {
  readonly post: (message: ToFrame) => void;
  /**
   * What lies under a point, asked of the page once it has laid the text the canvas shows; null
   * where the frame went before it answered (no answer, which is not "nothing there").
   */
  readonly hit: (point: Point) => Promise<ReadonlyArray<HitNode> | null>;
  /** `laid`: boxes as the page lays them out, what only moves them to be seen left out. */
  readonly looks: (
    nodes: ReadonlyArray<NodeId>,
    /** `brief`: each one's box, its parent's layout and its `position` alone (`ToFrame.styles`). */
    options?: { readonly laid?: boolean; readonly brief?: boolean },
  ) => Promise<ReadonlyArray<NodeLook>>;
  /**
   * The screen's page as it stands, still (`FromFrame.page`): answered once its rules are built,
   * however long the page takes to load; null when the frame goes first.
   */
  readonly page: () => Promise<string | null>;
  /** The keys go into the screen's frame: to the element written in there (`text-edit`). */
  readonly focus: () => void;
  /**
   * The frame takes presses itself until called again with false: a right press on the words
   * written in gets the browser's own menu for them (Cut, Copy, Paste).
   */
  readonly passPresses?: (on: boolean) => void;
  /** What the frame says of the element written in, and its keys, until the returned call. */
  readonly typing: (
    listener: (
      message: Extract<FromFrame, { readonly kind: "typed" | "key" | "mark" | "link" }>,
    ) => void,
  ) => () => void;
  /**
   * The page the frame had drawn as it said `version`, with an element of today's page as that
   * one names it; null where that page is not held any more or the element was not in it.
   */
  readonly drawn: (
    version: number,
    node: NodeId,
  ) => { readonly text: string; readonly node: NodeId } | null;
  /**
   * A picture the page draws of itself, `width` px wide (`FromFrame.still`), of the newest text
   * the frame was sent; null where the browser cannot draw a page so, the page did not draw in
   * time, or a newer text came meanwhile. `pictures`: the design's own, read by the app.
   */
  readonly still: (
    width: number,
    pictures?: ReadonlyArray<HandedPicture>,
    /** Only this part of the page, at its own scale (`stage/closePiece.ts`). */
    piece?: Piece,
  ) => Promise<FrameStill | null>;
}

/** A page's picture of itself as its frame drew it. */
export interface FrameStill {
  readonly bitmap: ImageBitmap;
  /** CSS px of what it shows: the frame's width and height. */
  readonly page: { readonly width: number; readonly height: number };
  /** False when a picture it shows could not be read and stands as the ground under it. */
  readonly whole: boolean;
  /**
   * Taken with every face and picture of the page in (the frame's `settled`): only such a picture
   * is kept in the browser, and only its height replaces a guess. Absent: not so taken.
   */
  readonly settled?: true;
  /** The height of what the page holds, as the frame measured it with the picture. */
  readonly holds?: number;
}

export interface DesignSessionState {
  readonly path: string;
  readonly sourceState: DesignSource["state"];
  readonly mayEdit: boolean;
  /**
   * Edits made while the Mate could not be reached wait to be sent: they stand on the canvas and
   * in undo, and go once it is back.
   */
  readonly heldForMate: boolean;
  /** What waits could not be kept in this browser: leaving the page would lose it. */
  readonly unkept: boolean;
  /** The Mate's own browser can bring a page of the web in as a screen. */
  readonly pagesOffered: boolean;
  /** The Mate finds open fonts by name and fetches them (`DesignSource.findFonts`). */
  readonly fontsFound: boolean;
  /**
   * Who is drawing, each on the screen it works on now: where its calls said, or the screen whose
   * file changed under its turn (`whoWrote`). A turn that touched no screen yet is not here.
   */
  readonly hands: ReadonlyArray<PlacedHand>;
  /**
   * Those at work who have no page of their own yet (a subagent just begun, one that only looks
   * things up, a Mate starting or waiting for its subagents): no pointer stands for them anywhere;
   * their faces stand in the corner bar until their calls name a page.
   */
  readonly unplacedHands: ReadonlyArray<DesignHand>;
  /**
   * An agent is at work in the design: a turn of this Mate's that drew or works here runs (its
   * writers, placed or not, waiting for subagents or thinking), or another Mate tells hands here.
   * While it holds, what the page will hold is drawn calm (a frame's named blocks, a component
   * not drawn yet), and nothing that stands moves by itself.
   */
  readonly working: boolean;
  /** What the conversation beside the canvas has its Mate do now (`DesignSource.doing`). */
  readonly doing: { readonly conversation: string; readonly words: string } | null;
  /** What the Mate makes into boxes now (`DesignSource.making`). */
  readonly making: ReadonlyArray<MakingBox>;
  /** The design it uses as its library, as it stands; null for none. Never written through here. */
  readonly library: DesignLibrary | null;
  /** What the conversation's last turn wrote of the app (`DesignSource.appWrites`). */
  readonly appWrites: DesignAppWrites | null;
  /** Every file as shown: the source's, with unconfirmed edits laid over. */
  readonly files: ReadonlyMap<string, DesignText>;
  /**
   * The design's pictures and fonts by file (`assets/hero.png`), each with the address a page
   * loads it from: the same map until one comes, goes or changes. Their texts are no file's.
   */
  readonly assets: DesignSource["assets"];
  /**
   * Files put into the design (`putAsset`) that `assets` does not list yet: the Mate has them, and
   * a page that names one before the list says so waits for it, never "did not load".
   */
  readonly assetsComing: ReadonlySet<string>;
  /**
   * Pictures another's step put in the place of one the page drew, coming with their save: each by
   * what the one it replaced was drawn as, drawn meanwhile (`picturesComing`), never an empty box.
   * Ends as its file comes, or after `COMING_MS`. Not on a save of the page: a save that does not
   * hold the step that named it (the colleague's own, a third person's) comes all the same.
   */
  readonly standIns: ReadonlyMap<string, string>;
  /** Screen files in their order on the canvas. */
  readonly screens: ReadonlyArray<string>;
  readonly manifest: DesignManifest;
  /** Where each screen stands, its height as its frame measured it. */
  readonly places: ReadonlyMap<string, Box>;
  /** Where each page of the running app stands, by its id (`layDesign`). */
  readonly livePlaces: ReadonlyMap<string, Box>;
  readonly heights: ReadonlyMap<string, number>;
  /** The screens whose frames have drawn and measured themselves since they came on the canvas. */
  readonly painted: ReadonlySet<string>;
  /**
   * The pages live now, real pages in their frames, most wanted first (`stage/liveScreens.ts`);
   * every other is its own picture on the stage.
   */
  readonly live: ReadonlyArray<string>;
  /**
   * Live pages whose frames are whole. Under a picture of the page as it is now, a frame that has
   * just come stands unseen until then; what shows is the stage's to say (`frameShows`).
   */
  readonly standing: ReadonlySet<string>;
  /**
   * The pages that have frames: the live ones, and those no longer live until the stage holds a
   * picture of what they show now (`letFrameGo`).
   */
  readonly framed: ReadonlyArray<string>;
  /**
   * The live pages stand as a picture taken of them while a zoom goes in (`zoomStill`): one that
   * comes meanwhile is not in it, so the stage shows every page's own picture over them.
   */
  readonly zoomHeld: boolean;
  /**
   * Pages whose frame said something moves in them for good: live while in sight and they may move
   * (`pagesMoving`, `liveScreens`).
   */
  readonly moving: ReadonlySet<string>;
  /** Pages an act asked to be live (`wake`, `keepAwake`) and still works on, once for each ask. */
  readonly woken: ReadonlyArray<string>;
  /** Pages in sight a dragged value of a variable shows on (`previewToken`): live while it is. */
  readonly previewing: ReadonlyArray<string>;
  /**
   * Pages in sight another person's dragged value of a variable shows on (`hearTone`): live while
   * it is, their frames over their pictures, as `previewing` is for one's own.
   */
  readonly toned: ReadonlyArray<string>;
  /** What this person's hand changes now, for the others in the room to see while it goes. */
  readonly handLook: HandLook | null;
  /** The theme's value this person drags now, for the others in the room (`HandTone`). */
  readonly handTone: HandTone | null;
  /** Whose steps were heard last over the room: what their hand let go is in the page now. */
  readonly heardFrom: { readonly seat: string } | null;
  /**
   * The canvas stands, seen: from the moment what is in its view has drawn (`showCanvas`) until
   * it goes (a tab left). Before, nothing on it moves by itself and nothing glides.
   */
  readonly shown: boolean;
  /** The screen the canvas opens at, asked for before it stood; null for the opening view. */
  readonly openAt: string | null;
  /** Where the canvas opens when it is shown, as somebody looked at it elsewhere (`showLook`). */
  readonly openLook: RoomView | null;
  /** The canvas element's own size, for fitting. */
  readonly viewport: { readonly width: number; readonly height: number };
  readonly view: CanvasView;
  readonly tool: CanvasTool;
  /** The tool held under a key (Space for the hand, Z for zoom); it gives way on release. */
  readonly heldTool: CanvasTool | null;
  readonly selection: CanvasSelection;
  readonly hover: CanvasHover | null;
  readonly drag: CanvasDrag | null;
  /**
   * Pages others hold now, as their hands play it: how far they pull them by their names
   * (`RoomPull`), how tall they pull a page's bottom edge (`RoomSize`). Shown so, with all that
   * stands on them, until their places or heights come (`heldPageBox`).
   */
  readonly pulled: ReadonlyMap<string, PageHeld>;
  /** This person's own page held by its bottom edge now: how tall, said to the room. */
  readonly sizing: { readonly screen: string; readonly height: number } | null;
  /** The element whose words are being typed in place. */
  readonly editingText: EditingText | null;
  /**
   * A page somebody else took away (a deletion, an undo, an agent, a merge) from under the field
   * the person writes in: it stands on in her window, field and all, until she leaves the field;
   * then it goes, and what she wrote is offered back (`show`, `TextEditor`).
   */
  readonly pageHeld: string | null;
  /** The person's changes that did not stand, each until they bring it back or let it go. */
  readonly offers: ReadonlyArray<BringBackOffer>;
  /** A field on the stage holds the person's keys (a note, the inspector): the view stays put. */
  readonly keysHeld: boolean;
  /** The note this person just put down: it takes their keys as it shows, nobody else's does. */
  readonly writeNote: string | null;
  /** The one note this person has open; every other stands folded to its mark. */
  readonly openNote: string | null;
  /** The page whose name is typed where it stands on the canvas (a double press on it, ⌘R). */
  readonly naming: string | null;
  /** Boxes of selected and hovered elements, per screen, as their frames last measured. */
  readonly boxes: ReadonlyMap<string, Readonly<Record<NodeId, SeenBox>>>;
  /** How many changes each screen's frame has drawn: looks are asked again at each. */
  readonly drawn: ReadonlyMap<string, number>;
  /**
   * Pages whose frame draws a walk in now, its wait for its writer's hand included: the frame
   * stands over its picture until the walk ends, and the page counts drawn again then.
   */
  readonly walkingIn: ReadonlySet<string>;
  /**
   * Pages (and the theme) an agent's call is writing now, shown as their picture so far: a picture of
   * the work under way among `files`, never saved, never a step; gone once the file lands, or the
   * person sets to work on the page. Nobody draws on a page while it is a picture.
   */
  readonly pictured: ReadonlySet<string>;
  /** The selected elements' computed look, for the inspector. */
  readonly looks: ReadonlyArray<NodeLook>;
  /**
   * Whom the view follows: a hand by its id, or a person by `person:` and their id
   * (`followedPerson`). Escape, or the person's own pan or zoom, ends it.
   */
  readonly following: string | null;
  /** How often one who may only look pressed to change something: the way to edit answers each. */
  readonly editAsked: number;
  /**
   * "Use a library…" asked for the library's menu: the Components page opens it once it stands,
   * with the keys in it, and this goes back to false.
   */
  readonly libraryAsked: boolean;
  readonly undo: ReadonlyArray<DesignChange>;
  readonly redo: ReadonlyArray<DesignChange>;
  readonly notice: DesignNotice | null;
  /**
   * Somebody else brought the design back to what it was: said until it is read, however much is
   * said of it besides, and to who is in the middle of a line until they are done.
   */
  readonly brought: string | null;
  /** The screens' theme on the canvas: null for the base one. */
  readonly screenTheme: string | null;
  /** How the canvas's ground reads to this person (the app's look): a loose text's paper asks it. */
  readonly groundScheme: "light" | "dark";
  /** The value shown of each other theme axis (`{ brand: "kiln" }`); an axis not listed: its base. */
  readonly screenAxes: Readonly<Record<string, string | null>>;
  /**
   * The variant a component's card draws as its own, by the card's file (`ghost`): style edits on
   * the card are then written for that variant alone. A card not listed draws its default and
   * edits every variant.
   */
  readonly cardVariants: Readonly<Record<string, string>>;
  /** A write is on its way to the source. */
  readonly writing: boolean;
  /** The text each screen shows after the person's own last edit: it lands without motion. */
  readonly ownTexts: ReadonlyMap<string, string>;
  /**
   * What made the files shown last: a person's hand (this person's step, or a colleague's heard over
   * the room), drawn at once on every page it touches, as at its maker's; or a text written with no
   * hand known (an agent's, a Mate's), which walks in.
   */
  readonly drawnBy: "hand" | "write";
  /** What two people changed at once, as the source last told it; a reader says each `seq` once. */
  readonly clashes: DesignSource["clashes"] | null;
  /**
   * What somebody's change just took of the person's recent work (`ownWork`), and who, where the
   * Mate says it: a new list each time, which a reader says once.
   */
  readonly taken: ReadonlyArray<
    WorkTaken & {
      readonly who: NonNullable<DesignText["who"]>;
    }
  >;
  /**
   * The counters of the steps the files' latest change brought (`toldOnce`): above the order this
   * canvas stood at before it, up to the one after; null before the first or where the Mate says none.
   */
  readonly lastChange: ToldRange | null;
  /** What this person was told of writes that took something of hers (`toldOnce`), newest last. */
  readonly told: ReadonlyArray<ToldLine>;
  /** The column beside the canvas stands open: layers, components or variables. */
  readonly layersOpen: boolean;
  /** Which page that column shows. */
  readonly columnPage: ColumnPage;
  /**
   * The card asked for last: where one card fits and two do not, it stands and the other gives
   * way (`canvas/cards.ts`).
   */
  readonly cardFront: CanvasCardSide;
  /** Components opened on the canvas as cards beside the screens (`parts/button.html`), in order. */
  readonly openParts: ReadonlyArray<string>;
  /** The page shown, by name (`design.json`'s `pages`); null: the first. */
  readonly page: string | null;
  /** What was selected, and the view, when each open component's card was gone to: its closing goes back there. */
  readonly cameFrom: ReadonlyMap<
    string,
    {
      readonly selection: CanvasSelection;
      /** The pages it was named in: closing chooses the same elements, whatever others drew. */
      readonly files: ReadonlyMap<string, DesignText>;
      readonly view: CanvasView;
      readonly viewOwner: ViewOwner;
      /** The width the use gone from stands at: the card draws the component that wide. */
      readonly width: number | null;
    }
  >;
  /** Pixels at the canvas's right edge that something floats over (the inspector): fits keep clear. */
  readonly insetRight: number;
  /** The same at its left edge (the layers). */
  readonly insetLeft: number;
  /** The same at its foot (a narrow canvas's sheet): a selection stands above it, fits keep clear. */
  readonly insetBottom: number;
  /** How wide the tools at the canvas's foot stand (their Mate's name is in them); 0 with none. */
  readonly toolsWidth: number;
  /** The person at this canvas by name, as the notes and replies they write are signed; null unknown. */
  readonly person: string | null;
  /** The same person by their Zerops user id: their own notes say You; null unknown. */
  readonly personId: string | null;
  /** Who moves the view now: the canvas while nobody touched it, the person's fit, or the person (`viewOwner.ts`). */
  readonly viewOwner: ViewOwner;
  /** The canvas's own menus: its command list (⌘P), or the one a right press opened at a stage point. */
  readonly menu:
    | { readonly kind: "commands" }
    | { readonly kind: "shortcuts" }
    | {
        readonly kind: "context";
        readonly at: Point;
        /**
         * The words under the press, whatever is selected: the whole line, in the page or inside
         * a use of a component. "Edit the words" writes in them.
         */
        readonly words?: { readonly screen: string; readonly node: NodeId };
      }
    | null;
}

/** An element whose words are being typed, followed from one text of its screen to the next. */
export interface EditingText {
  /** One a field opened: the element's name moves as the text around it does. */
  readonly id: number;
  readonly screen: string;
  readonly node: NodeId;
  /**
   * The design id of the element written in, where its page named its elements as the field
   * opened: it is followed by that id alone, never by what reads like it (two new texts side by
   * side read alike until typed in).
   */
  readonly element?: string;
  /**
   * Taken away meanwhile, by somebody else or by the person's own step (an undo): `node` names it
   * in the last text it stood in.
   */
  readonly gone?: "theirs" | "mine";
  /** Where on the page the person pressed for it: the cursor stands there; absent: every word is selected. */
  readonly at?: Point;
  /** Made by the Text tool for this field, one step with what is typed: left empty, it goes. */
  readonly made?: true;
}

/**
 * A file two people changed, as the source tells it: `theirs`, with the word that stands, and `mine`,
 * with the word of the one overruled. Joined to what the file holds by now, `theirs` the base,
 * `mine` comes back alone.
 */
type FileAside = NonNullable<DesignSource["clashes"]>["asides"][number] & {
  /**
   * The person's work put back by steps on the page as it stands (`ownWork`): her things taken
   * away as the elements they were, what she had deleted deleted again, by their ids.
   */
  readonly ops?: ReadonlyArray<Op>;
};

/** A change of the person's that somebody else's stands in place of, in one file. */
export interface BringBackOffer {
  readonly id: number;
  readonly who: string;
  /** What both changed, as it goes on a sentence: "the words of Home's heading". */
  readonly what: string;
  /** Both in one sentence, for one alone. */
  readonly line: string;
  /** The press that brings it back, where it says more than that. */
  readonly press?: string;
  readonly change: FileAside;
  /**
   * What it tells was deleted, by the ids its file names its elements by; empty: the page
   * itself. It goes by itself once all of it stands on the page again, whoever brought it back.
   */
  readonly deleted?: ReadonlyArray<string>;
}

export interface DesignSessionActions {
  /** The host hands the session each new value of its source. */
  readonly sync: (source: DesignSource) => void;
  /**
   * The other Mates drawing in the design, as each tells the design's room (`matesHands`): their
   * hands stand beside the Mate's own, the whole set each time.
   */
  readonly hearMates: (mates: ReadonlyArray<MateHandsHere>) => void;
  /**
   * The canvas goes: its seat's mark is let go, so the next canvas of the person's sends what it
   * left unsent; a step it makes after (its canvas back) takes a new mark.
   */
  readonly leave: () => void;
  /** The stage's size, its left edge `leftBy` further right: what is in view stands still on screen. */
  readonly setViewport: (size: { width: number; height: number }, leftBy?: number) => void;
  readonly setView: (view: CanvasView) => void;
  readonly panBy: (dx: number, dy: number) => void;
  /** Zooms by `factor` keeping the screen point `at` still. */
  readonly zoomAt: (at: Point, factor: number) => void;
  /** Glides to `zoom` about the stage's middle (the zoom's keys and menu). */
  readonly zoomTo: (zoom: number) => void;
  /** Glides to `factor` times the zoom the view is at, or going to (⌘+, ⌘−). */
  readonly zoomBy: (factor: number) => void;
  /** Glides to fit the boxes (world) in view; none: every screen. */
  readonly fit: (
    boxes?: ReadonlyArray<Box>,
    options?: { readonly upTo?: number; readonly glide?: boolean },
  ) => void;
  /**
   * Zooms to what is selected, at most `upTo` (8 for ⇧2, 1 for a first view: a design never
   * opens past 100 %).
   */
  readonly fitSelection: (options?: { readonly upTo?: number }) => void;
  readonly setTool: (tool: CanvasTool) => void;
  readonly holdTool: (tool: CanvasTool | null) => void;
  /**
   * A person's act, in the order of the presses: it runs at once when no act before it is still
   * being done, else when the last of them is; an act that asks the page (a drawn box's place,
   * a copy's) is done when its promise settles. So a press never lands on what was selected
   * before the act in front of it was done.
   */
  readonly inTurn: (act: () => void | Promise<unknown>) => void;
  readonly select: (selection: CanvasSelection) => void;
  readonly setHover: (hover: CanvasHover | null) => void;
  readonly setDrag: (drag: CanvasDrag | null) => void;
  /**
   * Others' steps heard over the room, as they made them (the newest of a stamp counts), with the
   * seat that made them: drawn here on the Mate's text as this canvas's own until a text of the
   * Mate's holds them, or `HEARD_MS` after their seat left; never sent, kept, counted or taken back.
   */
  readonly hearSteps: (steps: ReadonlyArray<OpStep>, seat: string) => void;
  /** The seats in the room now (`RoomPerson.id`): a heard step stands while its seat is here. */
  readonly seatsHere: (seats: ReadonlySet<string>) => void;
  /** Hears this canvas's steps as they are made, and each again as it grows: for the room. */
  readonly tellSteps: (listener: (steps: ReadonlyArray<OpStep>) => void) => () => void;
  /**
   * Pages another person holds, as this canvas plays it, by which hold of theirs (`who`): pulled by
   * their names, or a page's bottom edge; null: let go of.
   */
  readonly pull: (
    who: string,
    pull: { readonly pages: ReadonlyArray<string>; readonly held: PageHeld } | null,
  ) => void;
  /**
   * What moves the screens next glides there, as a tidy does: a gap the layers open under a held
   * screen's row, and its closing.
   */
  readonly glideScreens: () => void;
  /**
   * Opens a text field, or closes it. `joinsLast`: the field types into the person's newest step (a
   * text just placed), so one undo takes back the text and its words together.
   */
  readonly setEditingText: (
    editing: Pick<EditingText, "screen" | "node" | "at"> | null,
    options?: { readonly joinsLast?: boolean },
  ) => void;
  /** Offers back a change of the person's that did not stand. */
  readonly offerBack: (offer: Omit<BringBackOffer, "id">) => void;
  /** Brings it back as a change of the person's own, one undo step, or lets it go. */
  readonly answerOffer: (id: number, back: boolean) => void;
  /**
   * Whether a press would still bring back what `change` holds of the person's: the page lacks it,
   * or the page itself is still gone (none, or another make under its name).
   */
  readonly bringsBackNow: (change: BringBackOffer["change"]) => boolean;
  /** Whether the page standing as `file` is the make `made`, as its Mate tells it (`sameMake`). */
  readonly sameMakeNow: (file: string, made: DesignText["made"]) => boolean;
  /** What a live frame measured of its page, laid out at its device's height (`frame/runtime.ts`). */
  readonly setHeight: (screen: string, height: number) => void;
  /**
   * What pages measured at a screen's height, laid out once: pictures of many pages come
   * together. Only those taken with every face and picture in are kept (`pageHeights`).
   */
  readonly setHeights: (measured: ReadonlyMap<string, number>) => void;
  /** How tall a screen stands on the canvas when its page holds `measured`. */
  readonly standingHeight: (screen: string, measured: number) => number;
  /**
   * A screen shown this tall while its height is pulled; `held` false as the edge is let go (or
   * the pull broken off), which the room is told.
   */
  readonly previewHeight: (screen: string, height: number, held?: boolean) => void;
  readonly setBoxes: (screen: string, boxes: Readonly<Record<NodeId, SeenBox>>) => void;
  readonly setLooks: (looks: ReadonlyArray<NodeLook>) => void;
  readonly setDrawn: (screen: string) => void;
  /** Whether a drag let go on the page into a change waits for it (`preview`'s `keep`). */
  readonly landing: (screen: string) => boolean;
  /**
   * The page a drag was let go into stands in its frame and paints next: the drag goes from sight
   * now, so both come in one picture.
   */
  readonly landed: (screen: string) => void;
  /**
   * The text a page's frame drew last (its `drawn`, or the page it loaded; unknown: none yet): a
   * drag let go on that page waits no more once it is the text shown, which holds the let-go's step.
   */
  readonly drew: (screen: string, text: string | undefined) => void;
  readonly follow: (hand: string | null) => void;
  /**
   * Moves the view to `to` in one short ease (at once with reduced motion), as a press that shows a
   * place does: any move of the person's stops it where it is.
   */
  readonly glideView: (to: CanvasView, ms?: number, forKeys?: boolean) => void;
  /**
   * Brings boxes (world) into the room the cards and bars leave, moved no further than it must:
   * nothing moves when they are in it. What the person just made comes into sight so, never flown to.
   */
  readonly see: (boxes: ReadonlyArray<Box>) => void;
  /** What was chosen in a list, away from the canvas: wholly out of sight, it comes into view. */
  readonly seeChosen: () => void;
  readonly setKeysHeld: (held: boolean) => void;
  readonly setWriteNote: (note: string | null) => void;
  readonly setOpenNote: (note: string | null) => void;
  readonly setNaming: (screen: string | null) => void;
  /** The person takes the view (a press on the canvas): a glide stops; from now on it moves only by their hand. */
  readonly holdView: () => void;
  /** One who may only look tried to change something (a double press on words). */
  readonly askEdit: () => void;
  readonly askLibrary: (asked: boolean) => void;
  readonly setScreenTheme: (theme: string | null) => void;
  readonly setGroundScheme: (scheme: "light" | "dark") => void;
  /** Shows the screens in one value of another axis; null its base. */
  readonly setScreenAxis: (axis: string, value: string | null) => void;
  /** Chooses the variant a card draws and edits; null goes back to editing every variant. */
  readonly chooseCardVariant: (file: string, value: string | null) => void;
  readonly setLayersOpen: (open: boolean) => void;
  readonly setCardFront: (side: CanvasCardSide) => void;
  /** Opens the column on one of its pages. */
  readonly setColumnPage: (page: ColumnPage) => void;
  /** Go to component: its file as a card on the canvas, selected and in view. */
  readonly openPart: (file: string) => void;
  /** Shows another page of the design, fitted. */
  readonly setPage: (page: string | null) => void;
  /** Puts screens (or none) on a page, a new one when it has no such name, shown as it is made. */
  readonly moveToPage: (screens: ReadonlyArray<string>, page: string) => void;
  /** Closes a component's card: back to what was selected and the view when it was gone to. */
  readonly closePart: (file: string) => void;
  readonly setInsetRight: (pixels: number) => void;
  readonly setInsetLeft: (pixels: number) => void;
  readonly setInsetBottom: (pixels: number) => void;
  readonly setToolsWidth: (pixels: number) => void;
  readonly setPerson: (person: string | null, personId?: string | null) => void;
  readonly setMenu: (menu: DesignSessionState["menu"]) => void;
  /**
   * The first view of a design: the screen asked for (`openAt`), else every screen when that reads
   * (25 % or more), else the screens hands are drawing, together while that reads, else the first
   * one. Aimed again, unseen, as the screens measure, until the canvas is shown.
   */
  readonly openView: () => void;
  /** The canvas is shown, or (false) goes out of sight (`shown`). */
  readonly showCanvas: (shown: boolean) => void;
  /**
   * Shows a screen asked for from outside the canvas (a page pressed in the conversation): the
   * view glides to it, or, while the canvas is not shown yet, opens at it.
   */
  readonly showScreen: (screen: string) => void;
  /**
   * Looks where the person looked at the same design in another canvas (Edit in their own Mate):
   * that middle, at that zoom; while the canvas is not shown yet, it opens there.
   */
  readonly showLook: (look: RoomView) => void;
  /**
   * Where a screen stands on the stage, in its pixels, once `showScreen` has shown it: the box the
   * view opens or glides to, as the screen measures now (final once the canvas is `shown`). Null
   * for a screen not on the canvas.
   */
  readonly whereShown: (screen: string) => Box | null;
  /**
   * After screens came, went or grew, a turn drew or ended, or (`newRoom`) the conversation beside
   * the canvas went or came: the view moves where `viewMove` lets it.
   */
  readonly refit: (newRoom?: boolean) => void;
  /** Deletes screens' files, through the same queue as every write. */
  readonly removeFiles: (files: ReadonlyArray<string>) => void;
  /** Puts a picture or font into the design; answers its file name. */
  readonly putAsset: (file: File) => Promise<string>;
  /**
   * One file of a photo's folder under its exact name (the photo editor's Done); a flat picture
   * is waited for as a picture put in is.
   */
  readonly putPhotoFile: (file: string, bytes: Uint8Array) => Promise<void>;
  /**
   * Puts a font into the design: its file's name there, and what the file says of itself where
   * the Mate read it (`DesignSource.putFont`); a source that reads no fonts answers the name alone.
   */
  readonly putFont: NonNullable<DesignSource["putFont"]>;
  /** The open fonts meant by what was typed; nothing where `fontsFound` is false. */
  readonly findFonts: NonNullable<DesignSource["findFonts"]>;
  /** Takes an open font into the design (`DesignSource.takeFont`). */
  readonly takeFont: NonNullable<DesignSource["takeFont"]>;
  /** One of its pictures traced to SVG on the Mate; writes nothing. */
  readonly vectorise: (file: string, look: "flat" | "bw") => Promise<string>;
  /** One of the Mate's makes let go: read, or put in its box here (`DesignRead.madeDone`). */
  readonly madeDone: (id: string, how: "read" | "placed") => void;
  /** Files of the design at `from` copied into this one; where each landed. */
  readonly copyFrom: (
    from: string,
    files: ReadonlyArray<string>,
  ) => Promise<ReadonlyArray<{ readonly from: string; readonly file: string }>>;
  /** A picture's or font's address as a page loads it now (`composeScreen`'s `assetUrl`). */
  readonly assetUrl: (file: string) => string | null;
  /** Brings a page of the web in as a new screen (`pagesOffered`); refused where the Mate cannot. */
  readonly bringPage: NonNullable<DesignSource["bringPage"]>;
  /** The boxes an asset picture of a page carries, or that they could not be read. */
  readonly pictureBoxes: NonNullable<DesignSource["pictureBoxes"]>;
  /** Takes a picture of a page of the web into the assets (`pagesOffered`), its boxes inside. */
  readonly takePicture: NonNullable<DesignSource["takePicture"]>;
  /** The app's own files beside the design whose paths match; none where the source has no app. */
  readonly appFiles: (query: string) => Promise<ReadonlyArray<string>>;
  /** One of the app's files, whole; null when it cannot be read. */
  readonly appFile: (path: string) => Promise<string | null>;
  /** The lines of the app's own files a regular expression matches (up to 500). */
  readonly appMatches: (
    pattern: string,
  ) => Promise<ReadonlyArray<{ readonly path: string; readonly line: string }>>;
  /** Applies at once, writes behind; answers the selection after it, or null when it could not. */
  readonly edit: (
    screen: string,
    edits: ScreenEdit | ReadonlyArray<ScreenEdit>,
    /** The act it is one of, named where its press began (`DesignChange.run`): one change. */
    run?: string,
    /** The theme its values are written by, where not the design's own now (a held arrow's first). */
    theme?: string | null,
  ) => AppliedEdit | null;
  /**
   * Several files changed as one: one write and one undo step (a component made from a selection,
   * a variable renamed everywhere). A screen's edits follow its elements as `edit`'s do; the other
   * files are made from their current text. Nothing changes when any of it cannot be made.
   */
  readonly changeDesign: (change: {
    readonly screen?: { readonly file: string; readonly edits: ReadonlyArray<ScreenEdit> };
    readonly files?: ReadonlyArray<FileChange>;
    /** Saved from a text field still open, or as it closes: one step with what it saved before. */
    readonly typing?: number;
    /** The act it is one of, named where its press began (`DesignChange.run`): one change. */
    readonly run?: string;
    /** The theme the screen's edits are written by, where not the design's own now (`edit`). */
    readonly theme?: string | null;
    /**
     * False for what the canvas itself derives from the person's change (a page drawn from the
     * theme, drawn again): no step of its own, so one undo takes the change back and the canvas
     * derives again.
     */
    readonly history?: false;
  }) => AppliedEdit | null;
  /**
   * A value shown while it is dragged or scrubbed, never written; null takes it away. `keep`, with
   * null: the hand let go into a change, and what it showed stays in sight (on the page, and the
   * drag's marks) until the page that holds the change takes it away in one picture.
   */
  readonly preview: (screen: string, edit: ScreenEdit | null, keep?: boolean) => void;
  /** Values the person's hand just set by a press (an arrow), each element's: said as it goes. */
  readonly pressed: (
    screen: string,
    values: ReadonlyMap<NodeId, Readonly<Record<string, string | null>>>,
  ) => void;
  /**
   * Shows a variable's value while it is dragged on every page that uses it (`pagesUsing`) and
   * stands in `theme` (its own, else the canvas's): set on each such page's body, everything under
   * it takes it; nothing is saved. Null puts each back.
   */
  readonly previewToken: (name: string, theme: string | null, value: string | null) => void;
  /**
   * Another person's dragged value of a variable (`who`: theirs alone), shown on every page here
   * that uses it, never written; null takes it away. Kept, it stands until each page draws anew
   * (the change that holds it), a moment at most.
   */
  readonly hearTone: (who: string, tone: HeardTone | null) => void;
  /** Moves screens on the canvas: their places go into `design.json`. */
  /**
   * Puts screens at places of their own (out of their rows), as one change. `glide`: they move
   * there over a moment (a tidy), not at once (a drag let go). `unplace`: screens whose places go,
   * so they stand in their row, or a version under its screen, again. `flow`: screens laid in one
   * new row in this order, their places gone (a tidy of the whole design).
   */
  readonly placeScreens: (
    moves: ReadonlyMap<string, Point>,
    options?: {
      readonly glide?: boolean;
      readonly unplace?: ReadonlyArray<string>;
      readonly flow?: ReadonlyArray<string>;
      /** How wide the new row's lines may run before they wrap. */
      readonly wrap?: number;
      /** The act it is one of (`DesignChange.run`): one change. */
      readonly run?: string;
    },
  ) => void;
  /** Screens are gliding to new places (`placeScreens` with `glide`): their marks follow. */
  readonly gliding: boolean;
  /**
   * Changes `design.json` through the same queue as every write. `history: false` for the canvas's
   * own record (a link seen in step): no step the person's undo takes back.
   */
  readonly changeManifest: (
    change: (manifest: DesignManifest) => DesignManifest,
    options?: { readonly history?: boolean; readonly run?: string },
  ) => void;
  /**
   * `after` as a person's act leaves the design, every screen it does not place standing where it
   * stands now (`keepStanding`); `made`: the screens the act makes, by their texts.
   */
  readonly standStill: (
    before: DesignManifest,
    after: DesignManifest,
    made?: ReadonlyMap<string, string>,
  ) => DesignManifest;
  /** Writes a whole new file (a pasted screen, a new part); base null. */
  readonly createFile: (file: string, text: string) => void;
  /**
   * A new page's file (`freeScreenFile`): its title's words and this tab's tail, numbered past every
   * name this canvas has known of the design, standing or gone, and past `taken`. Two people's new
   * pages of one title never share a file, nor does a page made where one of that name stood.
   */
  readonly newScreenFile: (title: string, taken?: ReadonlySet<string>) => string;
  /** ⌘Z: takes back the person's own newest change; somebody else's never. */
  readonly undoChange: () => void;
  /**
   * The design's files as they would stand right after the change `id` (null: before every change
   * held): every later change taken back, newest first, anybody's, or the ones taken back made
   * again up to it; nothing is written. Null where `id` is not held or a
   * later change cannot be taken back from what stands.
   */
  readonly filesAt: (id: number | null) => ReadonlyMap<string, DesignText> | null;
  /** Takes back one change from the history, anybody's. */
  readonly takeBackChange: (id: number) => void;
  readonly redoChange: () => void;
  readonly say: (
    text: string,
    how?: { readonly takesBack: number } | { readonly lasts: number },
  ) => void;
  /**
   * What to say of a write a teller knows (`sayOnce`), kept as told: a line, more to the standing
   * line, its press, or nothing.
   */
  readonly heardOnce: (heard: Heard) => Say;
  /**
   * Says work under way until `work` settles: the notice stands, its spinner in it, and goes when
   * the work ends unless something else was said meanwhile. The caller says the outcome.
   */
  readonly sayWhile: (text: string, work: Promise<unknown>) => void;
  readonly dismissNotice: () => void;
  readonly dismissBrought: () => void;
  /** The tree of a screen as shown; cached by text. */
  readonly tree: (screen: string) => ScreenTree | null;
  /**
   * Whether this person's own steps, unsent or kept, change something of the piece at `node` in a
   * screen (it or what it holds): what is derived from that piece (a joined shape's outline) is
   * theirs to write; everybody else's canvas only shows it.
   */
  readonly ownStepIn: (screen: string, node: NodeId) => boolean;
  /**
   * What a screen is called among the design's others (`screenName.ts`): every place that shows a
   * screen's name asks here, and only a field that edits the title reads the title itself. A
   * component's card is called by its component.
   */
  readonly screenName: (screen: string) => string;
  readonly registerFrame: (screen: string, port: FramePort | null) => void;
  /**
   * A frame walked somebody else's change: told to everyone who hears walks. Pages one write made
   * together (a desktop page and its phone twin) draw in side by side, its writer's hand on the
   * first (`ToldWalk.beside`).
   */
  readonly walked: (screen: string, walk: FrameWalk) => void;
  /** Hears every screen's walks; the answer stops hearing. Nothing is kept. */
  readonly onWalk: (listener: (screen: string, walk: ToldWalk) => void) => () => void;
  /** The hand that made a screen's last change no person on this canvas made, if one did. */
  readonly writerOf: (screen: string) => string | null;
  /**
   * The text a page stood at, as its picture, when a hand's write came to it before it had a
   * frame: its frame opens on it and draws the write in, as a frame that stood draws it. Null
   * where nothing came unseen.
   */
  readonly drawnFrom: (screen: string) => string | null;
  /** A page's frame opened on what `drawnFrom` held: what came since reaches it drawn in. */
  readonly openedOn: (screen: string) => void;
  readonly frame: (screen: string) => FramePort | null;
  readonly setLive: (live: ReadonlyArray<string>) => void;
  readonly setZoomHeld: (held: boolean) => void;
  readonly setMoving: (screen: string, moves: boolean) => void;
  /** A page no longer live has its picture on the stage: its frame goes. */
  readonly letFrameGo: (screen: string) => void;
  /** A live page's frame stands seen over its picture, or no longer does. */
  readonly setStanding: (screen: string, standing: boolean) => void;
  /**
   * The screen's page, live and drawn, for an act that asks the page itself (a press, a drag, a
   * look): a picture wakes for it. Null if it does not come within `WAKES_WITHIN_MS`.
   */
  readonly wake: (screen: string) => Promise<FramePort | null>;
  /**
   * What lies under a point of a page, for a hand (a press, a pull, a right press, a drop): asked
   * of its frame once that has laid what the canvas shows; a frame that goes before it answers (a
   * page put to rest as its picture) is asked again by the page's next. Null where the page is not
   * there to ask (gone, or not woken): the hand does nothing, never as if nothing were there.
   */
  readonly hitAt: (screen: string, point: Point) => Promise<ReadonlyArray<HitNode> | null>;
  /**
   * Keeps the screen's page live while an act works on it past one question (an export drawing it):
   * held until the answer is called.
   */
  readonly keepAwake: (screen: string) => () => void;
}

export type DesignSession = DesignSessionState & DesignSessionActions;
export type DesignSessionStore = StoreApi<DesignSession>;

// ── Pending writes ─────────────────────────────────────────────────────────────────────────────

const NOTHING_TOLD: ReadonlyMap<string, DesignText> = new Map();

/** The same steps, one by one: a fold of them stands. */
const sameSteps = (a: ReadonlyArray<OpStep>, b: ReadonlyArray<OpStep>) =>
  a.length === b.length && a.every((step, at) => step === b[at]);

/** A file's ids by their place, read once per text object. */
const idMaps = new WeakMap<DesignText, IdMap>();
/** A file as ops name it: its text and its elements' ids (those its Mate named). */
const idText = (file: DesignText): IdText => {
  let ids = idMaps.get(file);
  if (ids === undefined) {
    ids = new Map((file.ids ?? []).map((id, at) => [at, id] as const));
    idMaps.set(file, ids);
  }
  return { text: file.text, ids };
};

/**
 * What an edit chose, in a file as it stands now: by the ids of what it chose; by its names only on
 * the very text it was named in. One the file does not hold is not chosen.
 */
export function chosenIn(
  file: DesignText | undefined,
  applied: AppliedEdit,
): ReadonlyArray<NodeId> {
  if (file === undefined) return [];
  // By its ids wherever the edit has them: the same bytes may stand in another order of ids (two
  // new texts alike); by its names only on the very text it was named in, and only without ids.
  if (applied.ids === undefined) return file.text === applied.text ? applied.selection : [];
  if (file.ids === undefined) return [];
  const order = elementOrder(readScreen(file.text));
  if (order.length !== file.ids.length) return [];
  return applied.ids.flatMap((id) => {
    const at = file.ids!.indexOf(id);
    return at < 0 ? [] : [order[at]!];
  });
}

/** The design id of an element, where its file's ids name every element of its text. */
const idOfNode = (
  ids: ReadonlyArray<string> | undefined,
  tree: ScreenTree,
  node: NodeId,
): string | undefined => {
  const order = elementOrder(tree);
  if (ids?.length !== order.length) return undefined;
  const at = order.indexOf(node);
  return at < 0 ? undefined : ids[at];
};

/**
 * The ids an edit's own ops give what it chose: what it put in, or what it moved or changed. A
 * copy and its original, or a new text and an untouched one, read alike: only the op says which
 * is new.
 */
const idsChosenBy = (edit: ScreenEdit, ops: ReadonlyArray<Op>): ReadonlyArray<string> => {
  const kind =
    edit.kind === "insert" || edit.kind === "duplicate" || edit.kind === "wrap"
      ? "insert"
      : edit.kind === "move"
        ? "move"
        : null;
  return [
    ...new Set(
      ops.flatMap((op) => ("id" in op && (kind === null || op.op === kind) ? [op.id] : [])),
    ),
  ];
};

/** How long the view takes to glide to a place it is asked to show. */
const GLIDE_MS = 420;
/** How long the person's zoom takes (⇧1, ⇧2, ⌘0, ⌘+, ⌘−): Figma's. */
const ZOOM_GLIDE_MS = 200;
/** The room a note on the ground takes, about: what a whole design's view keeps it in. */
const NOTE_ROOM = { width: 240, height: 120 };
/** How far down the corner bar reaches over the canvas, and the room a screen's name takes. */
const CORNER_BAR_CLEAR = 64;
/** The room kept between what an undo shows and the edges or what floats over them. */
const SEEN_CLEAR = 16;
const SCREEN_NAME_HEIGHT = 24;
/** The tools at the canvas's foot, with their gap: a fit keeps clear of them. */
const FOOT_TOOLS_CLEAR = 68;
/** The least zoom a whole design opens at; smaller, the rows that came last show. */
const READABLE_ZOOM = 0.12;
/** From this zoom a design opens whole: under it its pages are specks, and the rows that came last show. */
const WHOLE_ZOOM = 0.06;
/** How long screens take to glide to places a tidy gave them. */
export const SCREENS_GLIDE_MS = 260;
/** A view that follows arriving screens moves quicker than one the person asked for. */
const REFIT_GLIDE_MS = 250;
/** Presses this far apart are one run of the hand: after it, what they set is let go. */
const PRESSES_RUN_MS = 600;
/** How long a hand's look, ended, is said so before it is said no more. */
const HAND_ENDED_MS = 1000;
/** How soon edits the Mate could not take are sent again while it reads as live. */
const SEND_AGAIN_MS = 4000;
/**
 * How long another's step heard over the room stays here once its seat left the room (the while
 * every Mate lets another Mate's live change stand without that Mate's save), and at hand once a
 * text of the Mate's held it.
 */
const HEARD_MS = 45_000;
/** How far past every counter seen a heard step's may be: one further is somebody's mistake. */
const HEARD_CLOCK_MOST = 1_000_000;
/** Pages a dragged value of a variable makes live, at most. */
const PREVIEW_LIVE_MOST = 8;
/** How long another person's value let go into a change waits on a page for that change at most. */
const TONE_LANDS_MS = 1500;
/** A page seen too small to go live: by its longer side, as a phone's page is narrow and tall. */
const speck = (box: { readonly width: number; readonly height: number }, zoom: number) =>
  Math.max(box.width, box.height) * zoom < 64;
/** How many of them come live with one move of the drag. */
const PREVIEW_LIVE_EACH = 1;
const NO_PLACED_HANDS: ReadonlyArray<PlacedHand> = [];
const NO_MAKING: ReadonlyArray<MakingBox> = [];
const NO_UNPLACED_HANDS: ReadonlyArray<DesignHand> = [];
const NO_STAND_INS: ReadonlyMap<string, string> = new Map();
/**
 * The longest a page waits for a picture another's step named before its save brought its file: the
 * save comes a second or two after the step, a retried one within a minute.
 */
const COMING_MS = 60_000;
/** A view watching a turn draw glides out to a new page in the pointer's own unhurried ease. */
const WATCH_GLIDE_MS = 600;
/** The room a watching view keeps at its edges, in the stage's pixels; more at the bottom. */
const WATCH_EDGE = 48;
const WATCH_BOTTOM = 120;
/** How long an act waits at most for a page that is a picture to wake. */
const WAKES_WITHIN_MS = 2500;

/** A first page drawn into an empty view takes at most this share of the window's width. */
const FIRST_PAGE_SHARE = 0.6;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** How long changes by the same hand to the same file count as one for undo. */
const ONE_CHANGE_MS = 2500;
/**
 * The same value set on the same elements again (a field's arrows, a colour dragged in its picker)
 * is one act run on: one step while it goes on. Only a press of one look edit is: a press that sets
 * each thing its own value (line up, spread, resize of several) is an act of its own each time, and
 * one that runs on says so itself (`run`: a held arrow).
 */
const lookRun = (
  screen: { readonly file: string; readonly edits: ReadonlyArray<ScreenEdit> } | undefined,
  files: ReadonlyArray<FileChange>,
): string | undefined => {
  const only = screen?.edits.length === 1 ? screen.edits[0] : undefined;
  return screen === undefined || files.length > 0 || only?.kind !== "style"
    ? undefined
    : `look:${screen.file}:${only.nodes.join()}=${Object.keys(only.set).toSorted().join()}@${only.when?.prop ?? ""}=${only.when?.value ?? ""}`;
};

/** Edits that change no element's place in the tree: what was selected stays selected. */
const KEEPS_CHOICE: ReadonlySet<ScreenEdit["kind"]> = new Set(["style", "attribute", "words"]);
/**
 * Whether a person may draw on a source: one who may edit, once the Mate's place in the order is
 * read with the design (every step is stamped by it), and never a design found in a copy, which is
 * only looked at. Before the read, the design is being read.
 */
const drawable = (source: DesignSource): boolean =>
  source.mayEdit &&
  source.order !== undefined &&
  source.order !== null &&
  source.order.look !== true;

/** Said of a press the canvas refused because the page changed under it (a defect, logged too). */
const NOT_TAKEN = "That did not take: the page changed as you did it. Try it again.";

/** A scrub moves each frame: a pause this long ends its run of looks (`lookRun`). */
const RUN_MS = 1000;
const HISTORY_HELD = 200;
/**
 * How many texts' whole readings (`ScreenSource`: the parsed document, its elements and ranges) the
 * session keeps for its edits: the texts one edit goes through; a held file's tree is kept with its
 * text as long as that is held (`treeOfFile`), however many pages the design has.
 */
const TREES_HELD = 8;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function unionBox(boxes: ReadonlyArray<Box>): Box | null {
  if (boxes.length === 0) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const box of boxes) {
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Each screen's box with its measured height. */
/** Following a person, by their id: `follow(followPersonId(id))`. */
export const followPersonId = (person: string) => `person:${person}`;
/** The person a `following` names, or null for a hand. */
export const followedPerson = (following: string): string | null =>
  following.startsWith("person:") ? following.slice("person:".length) : null;

/**
 * Where a page stands while a hand holds it: pulled with others (`screens`), a loose thing's page
 * at the box its thing is pulled to, or a loose text's as large as its words are drawn while she
 * writes them (written once she leaves them, `huggedSize`); else as far as another person's hand
 * pulls it now (`pulled`).
 */
export function heldPageBox(state: DesignSession, screen: string, box: Box): Box {
  const { drag, editingText } = state;
  if (drag?.kind === "screens" && drag.screens.includes(screen))
    return { ...box, x: box.x + drag.by.x, y: box.y + drag.by.y };
  if (drag?.kind === "resize" && drag.loose && drag.screen === screen)
    return { ...drag.box, x: box.x + drag.box.x, y: box.y + drag.box.y };
  if (editingText?.screen === screen && !editingText.gone) {
    const words = state.boxes.get(screen)?.[editingText.node];
    const tree = words ? state.tree(screen) : null;
    const theme = state.files.get(THEME_FILE)?.text ?? null;
    if (words && tree && looseThingOf(tree, theme) === editingText.node)
      return { ...box, width: Math.ceil(words.width), height: Math.ceil(words.height) };
  }
  const held = state.pulled.get(screen);
  return held
    ? { ...box, x: box.x + held.x, y: box.y + held.y, height: held.height ?? box.height }
    : box;
}

/** A page another person holds: how far pulled, and how tall where they hold its bottom edge. */
export interface PageHeld {
  readonly x: number;
  readonly y: number;
  readonly height?: number;
}

export function screenBox(state: DesignSessionState, screen: string): Box | null {
  const place = state.places.get(screen);
  if (!place) return null;
  return { ...place, height: state.heights.get(screen) ?? place.height };
}

/**
 * Where a page is shown now (`heldPageBox` over where it stands): whatever is drawn on a page
 * (marks, plates, hands, notes, lines) stands by this, so it goes with the page in any hand.
 */
export function shownBox(state: DesignSession, screen: string): Box | null {
  const box = screenBox(state, screen);
  return box && heldPageBox(state, screen, box);
}

/** The view that looks where a look elsewhere did: its middle in this canvas's free room, its zoom. */
function lookView(state: DesignSessionState, look: RoomView): CanvasView | null {
  const box = screenBox(state, look.s);
  if (!box) return null;
  const { viewport, insetLeft, insetRight } = state;
  const zoom = clamp(look.z, MIN_ZOOM, MAX_ZOOM);
  return {
    zoom,
    x: (insetLeft + viewport.width - insetRight) / 2 - (box.x + look.x) * zoom,
    y: viewport.height / 2 - (box.y + look.y) * zoom,
  };
}

/**
 * The view a look kept from before opens at, where a page stands in the free room it opens in
 * (`keptViewOpens`); null where none does, or its page is not placed: the design opens as a fresh one.
 */
function lookOpens(state: DesignSessionState, look: RoomView): CanvasView | null {
  const view = lookView(state, look);
  if (view === null) return null;
  const { viewport, insetLeft, insetRight, insetBottom } = state;
  const opens = keptViewOpens({
    view,
    room: {
      x: insetLeft,
      y: 0,
      width: viewport.width - insetLeft - insetRight,
      height: viewport.height - insetBottom,
    },
    pages: state.screens.flatMap((screen) => {
      const box = screenBox(state, screen);
      return box === null ? [] : [box];
    }),
  });
  return opens === "fit" ? null : opens;
}

/** Whether any of the screen stands in the canvas's view. */
export function screenInView(state: DesignSessionState, screen: string): boolean {
  const box = screenBox(state, screen);
  if (!box) return false;
  const { view, viewport } = state;
  const left = view.x + box.x * view.zoom;
  const top = view.y + box.y * view.zoom;
  return (
    left < viewport.width &&
    left + box.width * view.zoom > 0 &&
    top < viewport.height &&
    top + box.height * view.zoom > 0
  );
}

/** The one page standing in the canvas's view, as a message says the person looks at it; null for none or several. */
export function pageInView(state: DesignSession): string | null {
  const seen = state.screens.filter((screen) => {
    const tree = state.tree(screen);
    return (
      screenInView(state, screen) &&
      (tree === null || looseThingOf(tree, state.files.get(THEME_FILE)?.text ?? null) === null)
    );
  });
  return seen.length === 1 ? seen[0]! : null;
}

/**
 * How tall a screen stands from what its frame measured of what it holds: at the height it names,
 * what it holds cut there; naming none, as tall as it holds and at least its device's height, so
 * an empty one stands as a frame of that size, never as a line.
 */
const standingHeight = (head: ScreenTree["head"], screen: string, measured: number): number =>
  head.height ?? Math.max(measured, leastHeight(head, screen));

/**
 * Whether two texts of a page are one page: the same bytes with the same element ids. A line taken
 * out and one alike put where it stood leaves the bytes as they were, never its ids.
 */
const samePage = (a: DesignText, b: DesignText): boolean =>
  a === b ||
  (a.text === b.text &&
    (a.ids === b.ids ||
      (a.ids !== undefined &&
        b.ids !== undefined &&
        a.ids.length === b.ids.length &&
        a.ids.every((id, at) => b.ids![at] === id))));

/**
 * The design's places with a page held under an open field (`pageHeld`) where it stood: its place,
 * its row and its canvas page as the design had them, so it stands still while she writes.
 */
const heldIn = (
  manifest: DesignManifest,
  was: DesignManifest,
  held: string | null,
): DesignManifest => {
  if (held === null) return manifest;
  const place = was.places[held];
  const row = was.rows[held];
  const group = was.pages.find((one) => one.screens.includes(held));
  return {
    ...manifest,
    ...(place === undefined ? {} : { places: { ...manifest.places, [held]: place } }),
    ...(row === undefined ? {} : { rows: { ...manifest.rows, [held]: row } }),
    pages:
      group === undefined || manifest.pages.some((one) => one.screens.includes(held))
        ? manifest.pages
        : manifest.pages.some((one) => one.name === group.name)
          ? manifest.pages.map((one) =>
              one.name === group.name ? { ...one, screens: [...one.screens, held] } : one,
            )
          : [...manifest.pages, { ...group, screens: [held] }],
  };
};

/**
 * `whole`: its first view, and the view that follows it, hold every screen however small.
 * `heights`: what its screens were last seen to measure, until each measures itself.
 */
export function createDesignSession(
  source: DesignSource,
  options: {
    readonly whole?: boolean;
    readonly heights?: ReadonlyMap<string, number>;
    /**
     * Where it opens, the person's: an earlier state where they look at now, the design as it is
     * where they left it. A view that has none of its pages in sight opens as without it.
     */
    readonly seen?: LookedView;
  } = {},
): DesignSessionStore {
  let latest = source;
  /** The other Mates drawing here, as the room told them last. */
  let matesTold: ReadonlyArray<MateHandsHere> = [];
  /** The files as the source last said, and as our own writes answered. */
  let confirmed = new Map<string, DesignText>();
  /** The person's steps the Mate has not taken yet, in the order they were made. */
  let pending: PendingStep[] = [];
  /**
   * Others' steps heard over the room, by stamp, the newest of each, with their seat. `known`: since
   * when the Mate knows the step for good (a text of its held it, it let it go, or it took the file
   * away): it goes from the hand `HEARD_MS` later. `went`: its file was taken away by the Mate since,
   * so it is in no text of that file ever again.
   */
  const heard = new Map<
    string,
    { step: OpStep; seat: string; known: number | null; went?: true }
  >();
  /** The seats in the room, as it said last (`seatsHere`); null: it has said none. */
  let seatsIn: ReadonlySet<string> | null = null;
  /** Since when each seat of a heard step is out of the room. */
  const seatLeft = new Map<string, number>();
  /** Whoever hears this canvas's steps as they are made (`tellSteps`). */
  const stepEars = new Set<(steps: ReadonlyArray<OpStep>) => void>();
  /** When the oldest heard step goes (`letHeardGo`). */
  let heardGoes: ReturnType<typeof setTimeout> | undefined;
  /** Pages others hold now, by who and which hold (`pull`). */
  const pulls = new Map<string, { pages: ReadonlyArray<string>; held: PageHeld }>();
  /** By file, the newest state of the Mate a write's answer gave it in. */
  const answered = new Map<string, number>();
  /** Files the last read told at an older state than an answer of ours: not told by it. */
  let readBehind: ReadonlySet<string> = new Set();
  /**
   * Per file the person's typed words wait in: the Mate's file the first of them was made on. The
   * waiting steps are shown on it, never on a newer one: every step it holds was seen before they
   * were stamped, so laid on top they stand in the order every Mate folds them by. On a newer page
   * another's words would stand under them that the Mates lay after them, and words typed on from
   * that page would say the line in another order than any Mate has it, leaving fragments. Only
   * words: looks and places settle by their own order and leave nothing behind.
   */
  const waitingOn = new Map<string, DesignText | undefined>();
  /** Their steps the Mate took that an undo or a redo on the stacks names: what it takes back. */
  const kept = new Map<string, OpStep>();
  /**
   * Steps the Mate holds that nothing else keeps here (hers no entry names any more, others' heard
   * and let go), kept while an entry on her stacks older than them, on their file, may still ask
   * for them: an undo laid over a text that holds them follows a value back through them
   * (`overText`'s `known`), so it gives back what stands without the undone step, never a value
   * somebody took back since. A step this canvas never heard cannot be followed: her undo of an
   * align, pressed before her canvas heard a colleague take back what the align stood on, shows
   * the align's recorded value until her Mate answers.
   */
  const known = new Map<string, OpStep>();
  /** The known steps by the look they set (`file`, element, prop), and what they take back. */
  const knownSetting = new Map<string, Set<OpStep>>();
  const knownTaking = new Map<string, number>();
  const settingKey = (file: string, id: string, prop: string, tokens: ReadonlyArray<string>) =>
    `${file}\n${id}\n${prop}\n${tokens.toSorted().join(" ")}`;
  const toKnown = (key: string, step: OpStep) => {
    if (known.has(key)) return;
    known.set(key, step);
    for (const op of step.ops)
      if (op.op === "style") {
        const at = settingKey(step.file, op.id, op.prop, op.add);
        knownSetting.set(at, (knownSetting.get(at) ?? new Set()).add(step));
      } else if (op.op === "undo")
        knownTaking.set(stampKey(op.of), (knownTaking.get(stampKey(op.of)) ?? 0) + 1);
  };
  const fromKnown = (key: string) => {
    const step = known.get(key);
    if (step === undefined) return;
    known.delete(key);
    for (const op of step.ops)
      if (op.op === "style") {
        const at = settingKey(step.file, op.id, op.prop, op.add);
        const set = knownSetting.get(at);
        set?.delete(step);
        if (set?.size === 0) knownSetting.delete(at);
      } else if (op.op === "undo") {
        const left = (knownTaking.get(stampKey(op.of)) ?? 1) - 1;
        if (left > 0) knownTaking.set(stampKey(op.of), left);
        else knownTaking.delete(stampKey(op.of));
      }
  };
  /**
   * The looks steps this canvas let go set (`settingKey`): an undo whose value ends on one of them
   * cannot follow it back, so it lays nothing there and the Mate's text shows (`overText`'s `backTo`).
   */
  const forgotSetting = new Set<string>();
  const forget = (step: OpStep) => {
    for (const op of step.ops)
      if (op.op === "style") forgotSetting.add(settingKey(step.file, op.id, op.prop, op.add));
  };
  const knownSteps: KnownSteps = {
    settingOf: (file, id, prop, tokens) => [
      ...(knownSetting.get(settingKey(file, id, prop, tokens)) ?? []),
    ],
    takesBack: (key) => knownTaking.has(key),
    forgot: (file, id, prop, tokens) => forgotSetting.has(settingKey(file, id, prop, tokens)),
  };
  /**
   * By file, the things the Mate's text let go as they stood in the last text that held them (the
   * page itself by its file), an entry kept while a waiting step of the person's or one of her undo
   * and redo entries deletes it (her undo of it brings it back as it stood there).
   */
  const lastHeld = new Map<string, Map<string, LastHeld>>();
  /**
   * Steps that went to the Mate once, answered or not, with the file they were folded on then: a
   * file come since may hold them already (the Mate's word of a step can come before its answer).
   */
  const everSent = new Map<string, DesignText | undefined>();
  /** Steps of this canvas the Mate said it holds (`written.took`): what the person's work is judged by. */
  const heldSteps = new Set<string>();
  /**
   * Steps the Mate took whose page has not come yet: a Mate that answers once the steps are kept,
   * before it folds them, answers the page as it stood. Each is laid over the Mate's text of its
   * file until a text holds it or lets it go, so what the person did never flashes back.
   */
  const tookUnshown = new Map<string, OpStep>();
  /**
   * Undos on their way the Mate said it did not take whole, somebody having built on what they
   * take back (`since`), as it made them again (`keptBuiltOn`): shown so from its word on.
   */
  const madeAgain = new Map<string, OpStep>();
  /** The Mate's last word of clashes this canvas has read (`DesignClashes.seq`). */
  let clashesRead: number | null = null;
  /** The highest counter of a step seen: the next one of this canvas's stamps past it. */
  let clockSeen = 0;
  /** Per file: the steps its shown text was folded from, over which text of the Mate's. */
  const folds = new Map<
    string,
    {
      readonly base: DesignText | undefined;
      readonly steps: ReadonlyArray<OpStep>;
      /** What her waiting undos brought back under the base (`broughtBack`), as it was said. */
      readonly back: string;
      readonly file: IdText | null;
    }
  >();
  /** The seats whose unsent steps this canvas keeps in the browser. */
  let keptSeats = new Set<string>();
  /** The browser could not keep them: said once. */
  let keepSaid = false;
  /** The page the person's last edit or undo was on: what holds still as the pages settle. */
  let workedOn: string | null = null;
  /** The steps a closed tab left of this design are put on once, when its Mate first speaks. */
  let adopted = false;
  /** This canvas's own mark, the end of its seat: claimed at its first step, let go as it goes. */
  let mark: ReturnType<NonNullable<DesignSource["unsent"]>["claimMark"]> | null = null;
  let writing = false;
  let changeId = 0;
  let noticeId = 0;
  /** Names a text field and an offer each, by turns. */
  let givenId = 0;
  /** What the person did here lately, held against what others change after it. */
  const work = ownWork();
  const frames = new Map<string, FramePort>();
  const walkers = new Set<(screen: string, walk: ToldWalk) => void>();
  /** The page each writer's hand last set off to walk, and when. */
  const walking = new Map<string, { readonly screen: string; readonly from: number }>();
  /**
   * Pages a hand wrote that had no frame: kept live (`keepAwake`) until their walk is drawn in,
   * so a page written beside the one its hand stands on is drawn in too, never its picture
   * redrawn whole.
   */
  const drawingIn = new Map<
    string,
    { readonly release: () => void; timer: ReturnType<typeof setTimeout> }
  >();
  /** When each page's walk under way ends: it counts drawn again then (`walkingIn`). */
  const walkEnds = new Map<string, ReturnType<typeof setTimeout>>();
  const walkIn = (screen: string, ms: number) => {
    clearTimeout(walkEnds.get(screen));
    const state = store.getState();
    if (!state.walkingIn.has(screen))
      store.setState({ walkingIn: new Set(state.walkingIn).add(screen) });
    walkEnds.set(
      screen,
      setTimeout(() => {
        walkEnds.delete(screen);
        const left = new Set(store.getState().walkingIn);
        left.delete(screen);
        store.setState({ walkingIn: left });
        store.getState().setDrawn(screen);
      }, ms),
    );
  };
  const holdDrawingIn = (screen: string, ms: number) => {
    const was = drawingIn.get(screen);
    if (was) clearTimeout(was.timer);
    const release = was?.release ?? store.getState().keepAwake(screen);
    drawingIn.set(screen, {
      release,
      timer: setTimeout(() => {
        drawingIn.delete(screen);
        release();
      }, ms),
    });
  };
  /** Each text as read, the latest kept: its tree, and its bytes for an edit (`applyEdit`). */
  const trees = new Map<string, ScreenSource>();
  /** A zoom to the selection asked before its elements were measured, with its options. */
  let fitWaiting: { readonly upTo?: number } | null = null;
  /**
   * The view the person's fit gave and what it fitted, while nobody has moved it since, with the
   * pages that had not measured their height then (`keepFit`).
   */
  let fitKept: {
    readonly view: CanvasView;
    readonly box: () => Box | null;
    readonly upTo: number;
    readonly unmeasured: ReadonlySet<string>;
  } | null = null;

  /** Heights a frame measured while a hand dragged, shown once it lets go. */
  const heldHeights = new Map<string, number>();
  /** The screen the followed hand was last seen on. */
  let followedScreen: string | null = null;
  /**
   * Screens a hand's turn changed though its calls named none: the hand stands there until its
   * calls name another (`over` is what they named when the change came).
   */
  const claims = new Map<string, { screen: string; over: string | null }>();
  /** Who made each screen's last change that no person here made. */
  const lastWriter = new Map<string, string>();
  /**
   * Each page's make as its Mate tells it (`made`, the step that made it or `before`), and the make
   * that stood before it where it went or a new make took its name (`pageWent`): a page that stands
   * again is the page an offer was taken from only where it is that make (`sameMake`), whatever its
   * words or elements.
   */
  const pageMade = new Map<string, string>();
  const pageWent = new Map<string, string>();
  /** A make as one word; unknown where its Mate says none. */
  const makeOf = (made: DesignText["made"]) =>
    made === undefined ? undefined : made === "before" ? made : stampKey(made);
  const showMake = (file: string, text: DesignText | undefined) => {
    const was = pageMade.get(file);
    const now = makeOf(text?.made);
    if (was !== undefined && was !== now) pageWent.set(file, was);
    if (now === undefined) pageMade.delete(file);
    else pageMade.set(file, now);
  };
  /** Whether two makes are one; an unknown one is none of them. */
  const sameMake = (made: string | undefined, other: string | undefined) =>
    made !== undefined && made === other;
  /** The make of the page each offer standing was taken from, by its id (`madeOf`). */
  const offerMade = new Map<number, string | undefined>();
  /**
   * The make of the page an offer was taken from: as it was when the offer came, the one that went
   * from under its name, else the one standing.
   */
  const madeOf = (offer: Pick<BringBackOffer, "change"> & { readonly id?: number }) =>
    offer.id !== undefined && offerMade.has(offer.id)
      ? offerMade.get(offer.id)
      : (pageWent.get(offer.change.file) ?? pageMade.get(offer.change.file));
  /**
   * Whether everything an offer tells was deleted stands on the page again, by the ids the page as
   * the canvas shows it names its elements by; the page itself, where it names nothing but the
   * page: that page's make under its name, another make being the page still gone.
   */
  const standsAgain = (
    offer: Pick<BringBackOffer, "change" | "deleted"> & { readonly id?: number },
    files: ReadonlyMap<string, DesignText>,
  ): boolean => {
    const { change, deleted } = offer;
    const file = files.get(change.file);
    if (deleted === undefined || file === undefined) return false;
    if (deleted.length === 0 && change.theirs === "")
      return sameMake(madeOf(offer), makeOf(file.made));
    return deleted.every((id) => file.ids?.includes(id) === true);
  };
  /**
   * Whether an offer's press still brings back what it names: the page as it stands lacks it, or
   * the page itself is still gone (none, or another make under its name). Asked when the offer
   * comes and whenever the page changes while it stands.
   */
  const bringsBack = (
    offer: Pick<BringBackOffer, "change"> & { readonly id?: number },
    files: ReadonlyMap<string, DesignText>,
  ): boolean => {
    const { change } = offer;
    const file = files.get(change.file);
    if (file === undefined) return change.theirs === "";
    const made = madeOf(offer);
    if (change.theirs === "" && !sameMake(made, makeOf(file.made))) return true;
    return asideStands(change, file.text);
  };
  /** The pages a variable's dragged value shows on (`previewToken`), for the files they were read from. */
  let tokenPages: {
    readonly name: string;
    readonly files: ReadonlyMap<string, DesignText>;
    readonly pages: ReadonlyArray<string>;
  } | null = null;
  /** The pages showing a dragged value now: each is put back when the drag ends. */
  let tokenShown = new Set<string>();
  /**
   * Pages a hand let go on into a change: the drag stays in sight on them as it was let go (its
   * line, its outline, the page live, never its older picture) until the page that holds the
   * change stands in its frame (`landed`), so it all goes in the frame's next picture.
   */
  const letGoOn = new Map<
    string,
    { readonly drag: DesignSession["drag"]; readonly stamped: number }
  >();
  /** How many steps of the person's this page has stamped (`stampNow`): a let-go's own come after. */
  let stamped = 0;
  /** The text each page's frame drew last, as it said (`drew`). */
  const drawnText = new Map<string, string>();
  /** The variable's value dragged now: a page whose frame comes meanwhile shows it too. */
  let tokenNow: {
    readonly name: string;
    readonly theme: string | null;
    readonly value: string;
  } | null = null;
  /**
   * Files a page names that another's step brought before their save (`picturesComing`), each until
   * it comes or `COMING_MS`: then a page still naming it says it did not load, as there is nothing
   * more to wait for.
   */
  const comingUntil = new Map<string, ReturnType<typeof setTimeout>>();
  /** Pages a hand wrote while they had no frame, by the text they stood at (`drawnFrom`). */
  const unseen = new Map<string, string>();
  /** The pages agents are writing, as the source tells them (`DesignSource.writing`). */
  let writingHeard: PagesWriting | null = null;
  let stopHearing: (() => void) | null = null;
  /**
   * Each page shown as a picture: its call, the file's text as the picture began (its file coming
   * ends it), when its call ended, its cut last drawn and when, the row a new page stands in, and
   * its hold on the page's frame.
   */
  const picturing = new Map<
    string,
    {
      readonly call: string;
      readonly fileAt: string | null;
      endedAt: number | null;
      cut: string | null;
      at: number;
      readonly place: RowSpot | null;
      readonly release: () => void;
    }
  >();
  /** The pictures that ended, by call and file: never shown again. */
  const picturesDone = new Set<string>();
  let pictureTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * The screens the turns under way have drawn, in the order they first did: the view that
   * follows holds them (`openingView`). Forgotten once no hand is left.
   */
  // The design was opened on what stood in it; one shown empty is opened by its first pages.
  let opened = true;
  /**
   * The opening stood, shown, with nobody drawing and no turn's new pages to take in: from then on
   * the view moves only by the person (`viewCause`). Its one writer is `settle`.
   */
  let settled = false;
  const turnScreens: string[] = [];
  /** The screens that stood when the turns under way began: what they draw beside them is new. */
  let turnFound: ReadonlySet<string> | null = null;
  /** The new pages of the turns that just ended, in the order drawn, until the view is told. */
  let turnMade: ReadonlyArray<string> | null = null;
  const onAPage = (file: string) => /\.html?$/iu.test(file) && !file.includes("/");
  const placeHands = (
    hands: ReadonlyArray<DesignHand>,
    standing: ReadonlyArray<string>,
  ): ReadonlyArray<PlacedHand> => {
    for (const id of claims.keys()) if (!hands.some((hand) => hand.id === id)) claims.delete(id);
    const placed = hands.flatMap((hand) => {
      const claim = claims.get(hand.id);
      const said = claim && claim.over === hand.screen ? claim.screen : hand.screen;
      // A hand stands only on the page its calls named: never one guessed from its task or the
      // view. A write of the theme, the manifest or a part stands on no page.
      return said !== null && onAPage(said) ? [{ ...hand, screen: said }] : [];
    });
    if (hands.length === 0) {
      // A turn that ended leaves nothing to draw in: a page framed later opens as it stands.
      unseen.clear();
      if (turnScreens.length > 0) {
        const found = turnFound;
        const made = turnScreens.filter((screen) => found === null || !found.has(screen));
        if (made.length > 0) turnMade = made;
      }
      turnScreens.length = 0;
      turnFound = null;
    } else if (turnFound === null) {
      turnFound = new Set(standing);
      turnMade = null;
    }
    for (const hand of placed)
      if (!turnScreens.includes(hand.screen)) turnScreens.push(hand.screen);
    return placed;
  };
  /** Who is at work here with no page of their own: a face in the corner bar, no pointer. */
  const unplaced = (
    hands: ReadonlyArray<DesignHand>,
    placed: ReadonlyArray<PlacedHand>,
  ): ReadonlyArray<DesignHand> => {
    const aside = hands.filter((hand) => !hand.copy && !placed.some((one) => one.id === hand.id));
    return aside.length === 0 ? NO_UNPLACED_HANDS : aside;
  };

  /** A component's card is titled by its name (`titledCard`), read once per tree. */
  const cards = new WeakMap<ScreenTree, ScreenTree>();
  const cardOf = (file: string, tree: ScreenTree): ScreenTree => {
    const known = cards.get(tree);
    if (known) return known;
    const titled = titledCard(file, tree);
    cards.set(tree, titled);
    return titled;
  };

  /**
   * The first heading a component in use draws (its own file's, else its library's), read when a
   * screen's names are: a section keeps the title its card gave it once the card is a component.
   */
  const partHeading = (node: ScreenNode): PartHeading | null => {
    const file = `${PARTS_FOLDER}${node.tag.slice(2)}.html`;
    const state = store.getState();
    const text = state.files.get(file)?.text ?? state.library?.files.get(file)?.text;
    if (text === undefined) return null;
    for (const each of treeOf(text).nodes.values())
      if (/^h[1-6]$/u.test(each.tag) && each.label !== "")
        return { tag: each.tag, words: each.label };
    return null;
  };

  const sourceOf = (text: string): ScreenSource => {
    const known = trees.get(text);
    if (known) {
      trees.delete(text);
      trees.set(text, known);
      return known;
    }
    return keepSource(text, readScreenSource(text, { partHeading }));
  };
  const keepSource = (text: string, read: ScreenSource) => {
    trees.set(text, read);
    if (trees.size > TREES_HELD) trees.delete(trees.keys().next().value!);
    return read;
  };
  const treeOf = (text: string): ScreenTree => sourceOf(text).tree;
  /**
   * The tree of a file as it stands, kept as long as that text of it is held: the canvas asks every
   * page for its tree at each move of the view, and a design of more pages than `TREES_HELD` read
   * all of them again each time.
   */
  const fileTrees = new WeakMap<DesignText, ScreenTree>();
  const treeOfFile = (file: DesignText): ScreenTree => {
    const known = fileTrees.get(file);
    if (known !== undefined) return known;
    const tree = treeOf(file.text);
    fileTrees.set(file, tree);
    return tree;
  };
  /**
   * A chosen page that is a loose thing (`looseThingOf`) is its thing: however it is chosen
   * (drawn, made, pasted, an undo or a redo, the marquee, the list, ⌘A), nobody chooses the paper
   * of one. Pages chosen with others that are pages stay pages; the same choice stays itself.
   */
  const thingsChosen = (
    files: ReadonlyMap<string, DesignText>,
    selection: CanvasSelection,
  ): CanvasSelection => {
    if (selection.kind !== "screens" || selection.screens.length === 0) return selection;
    const theme = files.get(THEME_FILE)?.text ?? null;
    const things: ChosenOnPage[] = [];
    for (const screen of selection.screens) {
      const text = files.get(screen)?.text;
      const node = text === undefined ? null : looseThingOf(treeOf(text), theme);
      if (node === null) return selection;
      things.push({ screen, nodes: [node] });
    }
    const [first, ...also] = things;
    return { kind: "nodes", ...first!, ...(also.length > 0 ? { also } : {}) };
  };

  /**
   * A choice named in the pages `was` held, in the pages `now` holds: each element followed by its
   * id where both pages have ids (`followAcross`), on the page in hand and on every page chosen
   * with it, what went left out; the page in hand gone, the next page chosen is in hand. The one
   * way a held choice comes to the page as it stands: what others put in or took out before it
   * moves nothing. Unchanged, the same choice.
   */
  const followChoice = (
    selection: CanvasSelection,
    was: ReadonlyMap<string, DesignText>,
    now: ReadonlyMap<string, DesignText>,
  ): CanvasSelection => {
    if (selection.kind !== "nodes") return selection;
    let moved = false;
    const pages = [
      { screen: selection.screen, nodes: selection.nodes },
      ...(selection.also ?? []),
    ].flatMap((page): ReadonlyArray<ChosenOnPage> => {
      const [before, after] = [was.get(page.screen), now.get(page.screen)];
      if (after === undefined) {
        moved = true;
        return [];
      }
      if (before !== undefined && samePage(before, after)) return [page];
      if (before === undefined) {
        const tree = treeOf(after.text);
        const nodes = page.nodes.filter((node) => tree.nodes.has(node.split("/")[0]!));
        if (nodes.length !== page.nodes.length) moved = true;
        return nodes.length > 0 ? [{ screen: page.screen, nodes }] : [];
      }
      const followed = followAcross(
        { tree: treeOf(before.text), ids: before.ids },
        { tree: treeOf(after.text), ids: after.ids },
        page.nodes,
      );
      const nodes = page.nodes.flatMap((node) => followed.get(node) ?? []);
      if (nodes.length !== page.nodes.length || nodes.some((node, at) => node !== page.nodes[at]))
        moved = true;
      return nodes.length > 0 ? [{ screen: page.screen, nodes }] : [];
    });
    if (!moved) return selection;
    const [first, ...also] = pages;
    return first === undefined
      ? NOTHING_SELECTED
      : { kind: "nodes", ...first, ...(also.length > 0 ? { also } : {}) };
  };

  /** What the pointer rests on, on the page as it is now: the same element, else the page itself. */
  const followHover = (
    hover: CanvasHover | null,
    was: ReadonlyMap<string, DesignText>,
    now: ReadonlyMap<string, DesignText>,
  ): CanvasHover | null => {
    if (hover === null) return null;
    const [before, after] = [was.get(hover.screen), now.get(hover.screen)];
    if (after === undefined) return null;
    if (hover.node === null || before === undefined || samePage(before, after)) return hover;
    const node = followAcross(
      { tree: treeOfFile(before), ids: before.ids },
      { tree: treeOfFile(after), ids: after.ids },
      [hover.node],
    ).get(hover.node);
    if (node === undefined) return { screen: hover.screen, node: null, box: null };
    return node === hover.node ? hover : { ...hover, node };
  };

  /** The glide under way and where it ends, stopped by any other move of the view. */
  let gliding: number | null = null;
  let glidingTo: CanvasView | null = null;
  const stopGlide = () => {
    if (gliding !== null) cancelAnimationFrame(gliding);
    gliding = null;
    glidingTo = null;
  };

  /**
   * The look the canvas opened at (where the person left it, where they looked in another canvas)
   * and the view it gave: it holds as the room and the pages' heights settle after the opening
   * (the bars and cards coming, the heights coming in), until anything else moves the view.
   */
  let lookHeld: RoomView | null = options.seen?.look ?? null;
  let heldView: CanvasView | null = null;
  /** The person's acts still being done, in order (`inTurn`); null: none. */
  let turn: Promise<unknown> | null = null;
  /** Whether the canvas's room was measured once: before, its size is a guess. */
  let roomKnown = false;

  const store = createStore<DesignSession>()((set, get, api) => {
    /**
     * A fit is the person's own of the pages as they stood: a page moved since, by anybody's hand,
     * ends it, and the view stays where it is (a view moves by its own person's hand only).
     */
    const fitEnds = (): { readonly viewOwner?: "person" } => {
      if (fitKept === null) return {};
      fitKept = null;
      return get().viewOwner === "fit" ? { viewOwner: "person" } : {};
    };

    const say = (text: string, how?: { readonly takesBack: number } | { readonly lasts: number }) =>
      set({ notice: { id: ++noticeId, text, ...how } });
    const sayWhile = (text: string, work: Promise<unknown>) => {
      const id = ++noticeId;
      set({ notice: { id, text, working: true } });
      const end = () => {
        if (get().notice?.id === id) set({ notice: null });
      };
      work.then(end, end);
    };

    /**
     * Every screen (versions too), every page of the running app and every note on the ground:
     * what ⇧1 shows and the view that follows holds, one derivation.
     */
    const wholeDesign = (state: DesignSessionState): Box[] => [
      ...state.screens.flatMap((screen) => screenBox(state, screen) ?? []),
      ...state.livePlaces.values(),
      ...state.manifest.notes.flatMap((note) =>
        note.screen === null
          ? [{ x: note.x, y: note.y, width: NOTE_ROOM.width, height: NOTE_ROOM.height }]
          : [],
      ),
    ];

    /**
     * The first view of a design, and the view that follows it while the person has not moved it,
     * never past 100 %. While turns draw: the screens they drew, so the drawing is watched, and
     * when they are too many for about 20 %, the latest that fit. Else the whole design, as ⇧1
     * shows it; only on opening, when that stands under about 6 %, the rows that came last (new
     * rows go under the rest). One row alone always opens whole: a page left out of it would stand
     * unseen under what floats at the edge.
     */
    const openingView = (state: DesignSessionState, opening = false): CanvasView | null => {
      // While a turn draws, the view holds all it drew so far; a first page alone never fills the
      // window, so the next ones have room beside it.
      const drawn = turnScreens.flatMap((screen) => screenBox(state, screen) ?? []);
      const watching = unionBox(drawn);
      if (watching) return viewToFit(watching, drawn.length === 1 ? FIRST_PAGE_SHARE : 1, true);
      const boxes = wholeDesign(state);
      const all = unionBox(boxes);
      if (!all) return null;
      const whole = viewToFit(all, 1);
      const oneRow =
        Math.max(...boxes.map((box) => box.y)) <
        Math.min(...boxes.map((box) => box.y + box.height));
      if (!opening || options.whole === true || oneRow || whole.zoom >= WHOLE_ZOOM) return whole;
      return latestThatFit(
        boxes.toSorted((a, b) => b.y - a.y || a.x - b.x),
        READABLE_ZOOM,
      );
    };

    /** What a design shown empty opens on: its one first page in the blank page's place, or all. */
    const firstView = (state: DesignSessionState): CanvasView | null => {
      const fit = openingView(state, true);
      const [only, ...more] = state.screens.flatMap((screen) => screenBox(state, screen) ?? []);
      return fit && only && more.length === 0 ? firstPageView(state, only, fit) : fit;
    };

    /**
     * While anybody draws: the views, at most at the present zoom, that hold what is in sight with
     * what was drawn, what was drawn alone, and the pages being drawn now, in that order
     * (`viewMove` takes the first pages are still recognised at); none where what was drawn is held.
     */
    const drawingViews = (state: DesignSessionState): ReadonlyArray<CanvasView> => {
      if (holdAt(state, state.view.zoom) === null) return [];
      const drawn = turnScreens.flatMap((screen) => screenBox(state, screen) ?? []);
      const seen = state.screens.flatMap((screen) =>
        !turnScreens.includes(screen) && screenInView(state, screen)
          ? (screenBox(state, screen) ?? [])
          : [],
      );
      const now = [...new Set(state.hands.map((hand) => hand.screen))].flatMap(
        (screen) => screenBox(state, screen) ?? [],
      );
      return [unionBox([...seen, ...drawn]), unionBox(drawn), unionBox(now)].flatMap((box) =>
        box ? [viewToFit(box, state.view.zoom)] : [],
      );
    };

    /**
     * A turn's new pages in the free part of the canvas, as they stand read line by line: as many
     * as are read there, the first always.
     */
    const madeView = (
      state: DesignSessionState,
      made: ReadonlyArray<string>,
    ): CanvasView | null => {
      const boxes = made
        .flatMap((screen) => screenBox(state, screen) ?? [])
        .toSorted((a, b) => a.y - b.y || a.x - b.x);
      return boxes.length === 0 ? null : latestThatFit(boxes, READ_ZOOM);
    };

    /**
     * The view at `zoom` that holds what the turns drew, moved as little as it takes; null when it
     * holds it already.
     */
    const holdAt = (state: DesignSessionState, zoom: number): CanvasView | null => {
      const box = unionBox(turnScreens.flatMap((screen) => screenBox(state, screen) ?? []));
      if (!box) return null;
      const { view, viewport, insetLeft, insetRight } = state;
      const pad = WATCH_EDGE;
      const left = insetLeft + pad;
      const right = viewport.width - insetRight - pad;
      const top = CORNER_BAR_CLEAR + SCREEN_NAME_HEIGHT;
      // The bottom bar and a writer's plate under its pointer stand there.
      const bottom = viewport.height - WATCH_BOTTOM;
      const x0 = view.x + box.x * zoom;
      const x1 = view.x + (box.x + box.width) * zoom;
      const y0 = view.y + box.y * zoom;
      const y1 = view.y + (box.y + box.height) * zoom;
      const dx = x0 < left ? left - x0 : x1 > right ? right - x1 : 0;
      const dy = y0 < top ? top - y0 : y1 > bottom ? bottom - y1 : 0;
      return dx === 0 && dy === 0 ? null : { zoom, x: view.x + dx, y: view.y + dy };
    };

    /** The first boxes, and each after while all still fit at `least`; at least the first. */
    const latestThatFit = (boxes: ReadonlyArray<Box>, least: number): CanvasView => {
      let shown = boxes[0]!;
      for (const box of boxes.slice(1)) {
        const wider = unionBox([shown, box])!;
        if (viewToFit(wider, 1).zoom < least) break;
        shown = wider;
      }
      return viewToFit(shown, 1);
    };

    const glideView = (to: CanvasView, ms = GLIDE_MS, forKeys = false) => {
      // Never under a person who writes, drags or has a field open: nothing that moves the view by
      // itself (a refit, a followed hand, a float opening) takes it while their hands are on it.
      // But for the keys on the glass (`forKeys`): they come up over what is being written, and
      // the view moves once so it is in sight.
      const now = get();
      if (now.drag !== null) return;
      if (!forKeys && (now.keysHeld || now.editingText !== null)) return;
      easeView(to, ms);
    };

    /** The view eased to `to` over `ms`, exact at its end; at once with reduced motion. */
    const easeView = (to: CanvasView, ms: number) => {
      stopGlide();
      const from = get().view;
      if (prefersReducedMotion() || typeof requestAnimationFrame === "undefined") {
        set({ view: to });
        return;
      }
      glidingTo = to;
      const start = performance.now();
      const { width, height } = get().viewport;
      // The world point at the stage's centre travels straight; zoom eases in its own scale, so a
      // big change of zoom reads as even.
      const centre = (view: CanvasView) => ({
        x: (width / 2 - view.x) / view.zoom,
        y: (height / 2 - view.y) / view.zoom,
      });
      const a = centre(from);
      const b = centre(to);
      const step = (now: number) => {
        const t = easeOut(Math.min(1, (now - start) / ms));
        const zoom = t === 1 ? to.zoom : from.zoom * (to.zoom / from.zoom) ** t;
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t;
        set({
          view: t === 1 ? to : { zoom, x: width / 2 - x * zoom, y: height / 2 - y * zoom },
        });
        gliding = t < 1 ? requestAnimationFrame(step) : null;
        if (t === 1) glidingTo = null;
      };
      gliding = requestAnimationFrame(step);
    };

    /** When a heard step goes: its while after the Mate knew it, or after its seat left. */
    const heardGoesAt = (one: { step: OpStep; seat: string; known: number | null }) =>
      heardWhile(one, [...heard.values()], seatLeft.get(one.seat), HEARD_MS);
    /** Heard steps past their while go, the page shown without them; one timer, for the soonest. */
    const letHeardGo = () => {
      clearTimeout(heardGoes);
      const soonest = Math.min(...[...heard.values()].map(heardGoesAt));
      if (!Number.isFinite(soonest)) return;
      heardGoes = setTimeout(
        () => {
          const before = heard.size;
          const gone: OpStep[] = [];
          for (const [key, one] of heard)
            if (heardGoesAt(one) <= performance.now()) {
              heard.delete(key);
              if (one.known === null) gone.push(one.step);
              else toKnown(key, one.step);
            }
          keepNamed();
          for (const seat of seatLeft.keys())
            if (![...heard.values()].some((one) => one.seat === seat)) seatLeft.delete(seat);
          letGoOnGone(gone);
          if (heard.size !== before) show(fold().files);
          letHeardGo();
        },
        Math.max(0, soonest - performance.now()),
      );
    };
    /**
     * What another made and never brought to a Mate (their seat left, the step let go) is gone, and
     * so is what the person did on it: her own steps on it, which wait at her Mate for a thing it
     * will never hold, go to it again under their stamps with nothing in them, and she is told once.
     */
    const letGoOnGone = (gone: ReadonlyArray<OpStep>) => {
      if (gone.length === 0) return;
      // What a step made is named by its stamp (`s:<seat>:<clock>:<n>`).
      const made = gone.map((step) => `"s:${step.seat}:${String(step.clock)}:`);
      const on = (step: OpStep) => {
        const said = JSON.stringify(step.ops);
        return step.ops.length > 0 && made.some((prefix) => said.includes(prefix));
      };
      const emptied = new Set<string>();
      pending = pending.map((one) => {
        if (!on(one.step)) return one;
        emptied.add(stampKey(one.step));
        return { ...one, step: { ...one.step, ops: [] } };
      });
      for (const [key, step] of kept)
        if (!emptied.has(key) && on(step)) {
          emptied.add(key);
          pending = [...pending, { step: { ...step, ops: [] } }];
        }
      if (emptied.size === 0) return;
      say(
        "Someone left before what they made reached the design: what you did to it went with it.",
      );
      keepUnsent();
      void flush();
    };
    /** The Mate knows a heard step for good from now (see `heard`). */
    const heardKnownNow = (step: OpStep) => {
      const one = heard.get(stampKey(step));
      if (!one || one.known !== null) return;
      one.known = performance.now();
      letHeardGo();
    };
    /** A heard step whose file the Mate took away since: it is in no text of that file again. */
    const went = (step: OpStep) => heard.get(stampKey(step))?.went === true;
    /**
     * The steps folded over a text of the Mate's, `on`, the one rule (`overText`): every step this
     * canvas knows, its own (`all`) and others' heard over the room, that `on` does not contain, in
     * stamp order; one that will never be in any text (let go, another make of the file) is
     * dropped; a waiting one that would stand over a later step `on` contains on the same value
     * waits. Always of the text it is folded on. A text that does not say what it holds (an older
     * Mate) is judged by what the Mate answered it took (`took`, only where `answered`) and, for a
     * step sent but not answered, by `mayHold`; with no text, the steps make the file from nothing
     * until the Mate has said all of them (named, let go, or its file taken away).
     */
    const toFoldOn = (
      on: DesignText | undefined,
      all: ReadonlyArray<OpStep>,
      file: string,
      mayHold: (on: DesignText | undefined) => ReadonlySet<string>,
      answered = true,
      /** Others' steps heard over the room: only on a text that says what it holds. */
      others: ReadonlyArray<OpStep> = [],
      /** What her waiting undos bring back under `on` (`broughtBack`). */
      brought: ReadonlyArray<BroughtThing> = [],
    ): ReadonlyArray<OpStep> => {
      if (on === undefined && others.length > 0) {
        const taken = [...kept.values()].filter(
          (own) => own.file === file && heldSteps.has(stampKey(own)),
        );
        // The person's own drop of the file, taken by her Mate, came past what was heard before it.
        const passed = (step: OpStep) =>
          taken.some(
            (own) =>
              own.ops.some((op) => op.op === "drop") &&
              (own.clock > step.clock || (own.clock === step.clock && own.seat > step.seat)),
          );
        // The Mate names the steps of a file it shows no text of with design.json, the index.
        const index = confirmed.get(MANIFEST_FILE)?.holds;
        const named = (step: OpStep) =>
          index !== undefined &&
          (holdsStep(index, step.seat, step.clock) || letGoStep(index, step.seat, step.clock));
        for (const step of others) if (passed(step) || named(step)) heardKnownNow(step);
        if (others.every((step) => went(step) || passed(step) || named(step)))
          return stepsToFold(file, all, kept);
        return stepsToFold(file, [...taken, ...others, ...all], kept);
      }
      const said = on?.holds;
      if (said === undefined)
        return stepsToFold(
          file,
          answered ? all.filter((step) => !heldSteps.has(stampKey(step))) : all,
          kept,
          mayHold(on),
        );
      const holds = (step: OpStep) => holdsStep(said, step.seat, step.clock);
      const atHand = new Map(kept);
      for (const step of all) if (holds(step)) atHand.set(stampKey(step), step);
      // A heard drop of another make of the file (none of its elements is in this text: the file
      // was made anew since) is in no text of this one.
      const ids = new Set(on?.ids ?? []);
      const anotherMake = (step: OpStep) =>
        ids.size > 0 &&
        step.ops.some(
          (op) =>
            op.op === "drop" && (op.ids ?? []).length > 0 && !op.ids!.some((id) => ids.has(id)),
        );
      // The Mate said it let the step go (another's, unsaved past its while): its wait is over too.
      const letGo = (step: OpStep) => letGoStep(said, step.seat, step.clock);
      for (const step of others) {
        atHand.set(stampKey(step), step);
        if (holds(step) || letGo(step) || anotherMake(step)) heardKnownNow(step);
      }
      const gone = (step: OpStep) => letGo(step) || anotherMake(step) || went(step);
      const mine = new Map(all.map((step) => [stampKey(step), step] as const));
      const stepOf = (stamp: StepStamp) =>
        mine.get(stampKey(stamp)) ?? atHand.get(stampKey(stamp)) ?? known.get(stampKey(stamp));
      return stepsToFold(
        file,
        overText(
          all,
          others,
          holds,
          gone,
          stepOf,
          on === undefined ? null : idText(on),
          [...mine.values(), ...[...kept.values()].filter((step) => step.file === file)],
          brought,
          knownSteps,
        ),
        atHand,
      );
    };
    /**
     * Every file as shown: what the Mate shows with the person's steps it has not taken put on it
     * by every Mate's own fold (`foldFile`), so the canvas and the Mate cannot differ. What of a
     * step finds no place here is never told from here: only the Mate, which holds every step,
     * says what is lost (its clashes).
     */
    const fold = (
      /** Others' steps heard too (`hearSteps`); not in what goes to the Mate. */
      withHeard = true,
    ): { files: Map<string, DesignText> } => {
      const files = new Map(confirmed);
      const others = withHeard ? [...heard.values()].map(({ step }) => step) : [];
      for (const [key, step] of tookUnshown) {
        const said = confirmed.get(step.file)?.holds;
        if (
          said === undefined ||
          holdsStep(said, step.seat, step.clock) ||
          letGoStep(said, step.seat, step.clock) ||
          pending.some((one) => stampKey(one.step) === key)
        )
          tookUnshown.delete(key);
      }
      const unshown = [...tookUnshown.values()];
      const touched = [
        ...new Set(
          [...pending, ...[...others, ...unshown].map((step) => ({ step }))].map(
            ({ step }) => step.file,
          ),
        ),
      ];
      // The theme first: a page's look ops write classes by it.
      touched.sort((a, b) => (a === THEME_FILE ? -1 : b === THEME_FILE ? 1 : 0));
      const all = [...pending.map(({ step }) => madeAgain.get(stampKey(step)) ?? step), ...unshown];
      for (const key of madeAgain.keys())
        if (!pending.some(({ step }) => stampKey(step) === key)) madeAgain.delete(key);
      for (const [file] of folds) if (!touched.includes(file)) folds.delete(file);
      for (const file of waitingOn.keys()) if (!touched.includes(file)) waitingOn.delete(file);
      /** What her waiting undos bring back that the Mate's text of a file took (`broughtBack`). */
      const backOf = (file: string, said: DesignText["holds"]) => {
        const store = lastHeld.get(file);
        if (said === undefined || store === undefined) return undefined;
        const steps = new Map(
          [...kept.values(), ...all].map((step) => [stampKey(step), step] as const),
        );
        return broughtBack(
          file,
          all,
          (step) => holdsStep(said, step.seat, step.clock),
          (stamp) => steps.get(stampKey(stamp)),
          (id) => store.get(id),
        );
      };
      /** A text of the Mate's with what her waiting undos bring back put under it. */
      const under = (file: string, text: DesignText | undefined): IdText | null => {
        if (text === undefined) return null;
        const back = backOf(file, text.holds);
        return back === undefined ? idText(text) : underText(file, idText(text), back);
      };
      /**
       * Where the Mate shows no text of a file, the page her waiting undo brings back, as the last
       * text that held it, holding what the index says the Mate holds of the file (`toFoldOn`).
       */
      const pageOf = (file: string): DesignText | undefined => {
        const index = confirmed.get(MANIFEST_FILE)?.holds;
        const page = backOf(file, index)?.page;
        return page === undefined
          ? undefined
          : { file, revision: "", text: page.html, ids: [...page.ids], holds: index };
      };
      for (const file of touched) {
        if (!waitingOn.has(file)) waitingOn.set(file, confirmed.get(file));
        const base = confirmed.get(file) ?? pageOf(file);
        const held = waitingOn.get(file);
        // Sent and folded on another file than now: what stands may hold them (`stepsToFold`).
        const mayHold = (on: DesignText | undefined) =>
          new Set(
            all.flatMap((step) => {
              const key = stampKey(step);
              return step.file === file && everSent.has(key) && everSent.get(key) !== on
                ? [key]
                : [];
            }),
          );
        // On the Mate's newest page only what it has not taken: a step it took is in that page,
        // with what of others' this canvas cannot know.
        const theirs = others.filter((step) => step.file === file);
        // An undo of a deletion her Mate holds lays no step over it: what it brings back under the
        // text (`broughtBack`) is asked anew each time, so the fold is never kept without it.
        const back = base === undefined ? undefined : backOf(file, base.holds);
        const steps = toFoldOn(base, all, file, mayHold, true, theirs, back?.things);
        const folded = folds.get(file);
        const brought = JSON.stringify(back ?? null);
        let shown: IdText | null;
        if (
          folded !== undefined &&
          folded.base === base &&
          sameSteps(folded.steps, steps) &&
          folded.back === brought
        ) {
          shown = folded.file;
        } else {
          const on =
            base === undefined
              ? null
              : back === undefined
                ? idText(base)
                : underText(file, idText(base), back);
          shown = foldFile(file, on, steps);
        }
        folds.set(file, { base, steps, back: brought, file: shown });
        // The lines the person's words wait in stand as they were typed on (`waitingOn`), the rest
        // of the page as the Mate tells it now.
        const lines = new Set(
          all.flatMap((step) =>
            step.file === file
              ? step.ops.flatMap((op) => (op.op === "runs" || op.op === "text" ? [op.id] : []))
              : [],
          ),
        );
        if (lines.size === 0) waitingOn.delete(file);
        else if (held !== base && shown !== null && held !== undefined) {
          const typedOn = foldFile(
            file,
            under(file, held),
            toFoldOn(held, all, file, mayHold, false, theirs, backOf(file, held.holds)?.things),
          );
          if (typedOn !== null) shown = linesFrom(shown, typedOn, lines);
        }
        if (shown === null) files.delete(file);
        else
          files.set(file, {
            ...(base ?? { file, revision: "" }),
            text: shown.text,
            ids: [...shown.ids.values()],
          });
      }
      return { files };
    };

    /**
     * The person's next step's stamp: their seat at this Mate, one past every counter seen. Edits
     * are taken only once the Mate's order is read (`mayEdit`), so it is always there.
     */
    /** Every file name this canvas has known of the design, standing or gone (`newScreenFile`). */
    const everNamed = new Set<string>();
    /** This page load, apart from any other that takes the same mark (`newScreenFile`). */
    const loaded = Math.random().toString(36).slice(2, 8);
    /** This tab's mark, claimed at its first need. A test page hands no store: a mark of its own. */
    const markNow = () =>
      (mark ??= latest.unsent?.claimMark() ?? {
        mark: Math.random().toString(36).slice(2, 10),
        release: () => {},
      }).mark;
    const stampNow = (): StepStamp => {
      const order = latest.order;
      if (order === undefined || order === null)
        throw new Error("A step is stamped only once its Mate's order is read.");
      clockSeen = Math.max(clockSeen, order.clock) + 1;
      stamped += 1;
      return { seat: canvasSeatOf(order.seat, markNow()), clock: clockSeen };
    };

    /**
     * Keeps the unsent steps in the browser, by seat, until the Mate takes them; a browser that
     * cannot is said once, and the person goes on.
     */
    const keepUnsent = () => {
      const { order, unsent } = latest;
      if (unsent === undefined || order === undefined || order === null) return;
      const bySeat = new Map<string, OpStep[]>();
      for (const { step } of pending)
        bySeat.set(step.seat, [...(bySeat.get(step.seat) ?? []), step]);
      let unkept = false;
      for (const seat of new Set([...keptSeats, ...bySeat.keys()])) {
        const fine = unsent.keep(
          { seat: order.seat, path: latest.path },
          seat,
          bySeat.get(seat) ?? [],
        );
        if (fine) continue;
        unkept = true;
        if (!keepSaid) {
          keepSaid = true;
          say("This browser cannot keep what you draw until your Mate has it. Keep this tab open.");
        }
      }
      keptSeats = new Set(bySeat.keys());
      if (get().unkept !== unkept) set({ unkept });
    };

    /**
     * Once the Mate speaks steps: what this person drew of the design in a tab closed before its
     * Mate took it (this one before a reload too) is put on what the Mate shows, and sent again.
     */
    const adopt = () => {
      const { order, unsent } = latest;
      if (adopted || unsent === undefined || order === undefined || order === null) return;
      adopted = true;
      void unsent.load({ seat: order.seat, path: latest.path }).then((steps) => {
        const known = new Set(pending.map(({ step }) => stampKey(step)));
        const left = steps.filter((step) => !known.has(stampKey(step)));
        if (left.length === 0) return;
        for (const step of left) clockSeen = Math.max(clockSeen, step.clock);
        pending = [...left.map((step) => ({ step })), ...pending].toSorted(
          (a, b) => a.step.clock - b.step.clock,
        );
        const { files } = fold();
        show(files, {}, true);
        keepUnsent();
        void flush();
      });
    };

    /**
     * Taken steps stay while an undo or a redo on the stacks, or an unsent step, names them, also
     * through the undos they are; the rest go.
     */
    /**
     * A drag let go on `screen` is owned by its step: it ends once the page's frame has drawn the text
     * shown (which holds the step, or holds it no more where the step went back), and at once where
     * no frame shows that page. Nothing else ends it, and it waits for no word that may never come.
     */
    const settleLetGo = (screen: string) => {
      const letGo = letGoOn.get(screen);
      if (letGo === undefined) return;
      // Recorded before its step is made (the hands let go, then write): the page that holds the
      // step is not shown yet, whatever the frame drew.
      if (
        frames.has(screen) &&
        (stamped === letGo.stamped || drawnText.get(screen) !== get().files.get(screen)?.text)
      )
        return;
      get().landed(screen);
    };
    /** What the next text of the Mate's lets go of a file, kept as the last text held it. */
    const noteLetGo = (file: string, was: DesignText | undefined, now: DesignText | undefined) => {
      if (was?.ids === undefined || was === now) return;
      const gone = thingsLetGo({ text: was.text, ids: was.ids }, now?.ids ?? []);
      if (gone.size === 0 && now !== undefined) return;
      const store = lastHeld.get(file) ?? new Map();
      for (const [id, thing] of gone) store.set(id, { ...thing, holds: was.holds });
      // The page itself, by its file, where the next text has none of it.
      if (now === undefined) store.set(file, { html: was.text, ids: was.ids });
      lastHeld.set(file, store);
      keepLastHeld();
    };
    /**
     * An entry goes once nothing waiting and no undo or redo entry of hers deletes its thing, or
     * for a page, drops or makes it.
     */
    const keepLastHeld = () => {
      const deleted = new Set(
        [...pending.map(({ step }) => step), ...kept.values()].flatMap((step) =>
          step.ops.flatMap((op) =>
            op.op === "delete" ? op.ids : op.op === "drop" || op.op === "make" ? [step.file] : [],
          ),
        ),
      );
      for (const [file, store] of lastHeld) {
        for (const id of store.keys()) if (!deleted.has(id)) store.delete(id);
        if (store.size === 0) lastHeld.delete(file);
      }
    };
    const keepNamed = () => {
      const { undo, redo } = get();
      const named = new Set(
        [...undo, ...redo].flatMap((change) => (change.steps ?? []).map(stampKey)),
      );
      const reach = (step: OpStep) => {
        for (const op of step.ops) {
          if (op.op !== "undo") continue;
          const key = stampKey(op.of);
          if (named.has(key)) continue;
          named.add(key);
          const one = kept.get(key);
          if (one !== undefined) reach(one);
        }
      };
      for (const { step } of pending) reach(step);
      for (const key of named) {
        const one = kept.get(key);
        if (one !== undefined) reach(one);
      }
      // By file, the oldest step an entry names: what is later on that file may still be asked for.
      const oldest = new Map<string, OpStep>();
      for (const key of named) {
        const one = kept.get(key) ?? known.get(key);
        if (one === undefined) continue;
        const was = oldest.get(one.file);
        if (was === undefined || later(was, one)) oldest.set(one.file, one);
      }
      const asked = (step: OpStep) => {
        const from = oldest.get(step.file);
        return from !== undefined && !later(from, step);
      };
      for (const [key, one] of kept)
        if (!named.has(key)) {
          kept.delete(key);
          if (asked(one)) toKnown(key, one);
          else forget(one);
        }
      for (const [key, one] of known)
        if (named.has(key)) fromKnown(key);
        else if (!asked(one)) {
          fromKnown(key);
          forget(one);
        }
      keepLastHeld();
    };

    /** Where the screens stand, versions in rows under their screens (`placeScreens`). */
    let glidingTimer: ReturnType<typeof setTimeout> | undefined;
    /** Screens that move now glide there, and their marks with them. */
    const glide = () => {
      if (prefersReducedMotion()) return;
      clearTimeout(glidingTimer);
      set({ gliding: true });
      glidingTimer = setTimeout(() => set({ gliding: false }), SCREENS_GLIDE_MS + 60);
    };
    const placeAll = (
      files: ReadonlyMap<string, DesignText>,
      screens: ReadonlyArray<string>,
      manifest: DesignManifest,
      heights: ReadonlyMap<string, number>,
      /** An agent works: what stands keeps its place, a screen laid now is laid with room. */
      still: { readonly places: ReadonlyMap<string, Box> } | null = null,
    ) => {
      const heads = screens.map((file) => ({ file, head: treeOfFile(files.get(file)!).head }));
      // With room: each screen as tall as it is, or as WORKING_ROOM times its width if taller, so
      // a page still being written grows into its room and moves nothing under it.
      const roomy =
        still === null
          ? heights
          : new Map(
              heads.map(({ file, head }) => {
                const tall = heights.get(file) ?? 0;
                // A screen that names its height stands that tall, room or not.
                return [
                  file,
                  head.height === null ? Math.max(tall, head.width * WORKING_ROOM) : tall,
                ] as const;
              }),
            );
      const laid = layDesign({ screens: heads, manifest, heights: roomy });
      const places =
        still === null ? laid.screens : standingStill(laid.screens, still.places, heights);
      // Versions without a place follow their screen: the canvas never holds them.
      return { places, livePlaces: laid.live, rows: versionRows(screens, manifest) };
    };

    /** Edits this canvas made, counted: a value let go into one was kept, else broken off. */
    let editsMade = 0;
    let editsAtLook = 0;
    /** The theme as a dragged value's gesture began: a change of it in the same moment keeps it. */
    let themeAtTone: string | undefined;
    let handEnds: ReturnType<typeof setTimeout> | undefined;
    /** The hand's look ends: kept or broken off, said so a while, then nothing. */
    const endHand = (ended: "kept" | "dropped") => {
      clearTimeout(handEnds);
      const look = get().handLook;
      if (!look || look.ended !== null) return;
      set({ handLook: { ...look, ended } });
      handEnds = setTimeout(() => set({ handLook: null }), HAND_ENDED_MS);
    };
    /** What a value dragged or scrubbed shows, for the room: let go, kept if an edit came with it. */
    const handShows = (screen: string, edit: ScreenEdit | null) => {
      if (edit?.kind === "style" && edit.nodes.length > 0) {
        clearTimeout(handEnds);
        editsAtLook = editsMade;
        set({
          handLook: {
            screen,
            nodes: edit.nodes,
            values: edit.nodes.map(() => edit.set),
            at: performance.now(),
            eased: true,
            ended: null,
          },
        });
        return;
      }
      const look = get().handLook;
      if (edit !== null || !look?.eased || look.ended !== null || look.screen !== screen) return;
      // The change it is let go into is written in the same moment, before or just after.
      queueMicrotask(() => endHand(editsMade > editsAtLook ? "kept" : "dropped"));
    };

    /** A value shown on a page's frame while it is dragged, never written; null takes it away. */
    const showOn = (screen: string, edit: ScreenEdit | null, keep = false) => {
      const port = frames.get(screen);
      if (!port) return;
      if (!edit) port.post({ kind: "preview", nodes: [], set: {}, ...(keep ? { keep } : {}) });
      else if (edit.kind === "style")
        port.post({ kind: "preview", nodes: edit.nodes, set: edit.set });
    };

    /**
     * The places as the heights now stand: rows (and versions) under a screen that grew move
     * down, gliding.
     */
    /**
     * A loose text's page is as large as its words are drawn: derived, no step of its own, once she
     * has left them (while she writes, it is drawn so: `heldPageBox`).
     */
    const hugWords = (screen: string) => {
      const { editingText, boxes } = get();
      if (editingText?.screen === screen && !editingText.gone) return;
      const hug = huggedSize(get(), screen, boxes.get(screen) ?? {});
      if (hug !== null)
        get().changeDesign({
          screen: { file: screen, edits: [{ kind: "head", ...hug }] },
          history: false,
        });
    };
    const relayout = (heights: ReadonlyMap<string, number>) => {
      const state = get();
      const { places, livePlaces } = placeAll(
        state.files,
        state.screens,
        state.manifest,
        heights,
        state.working ? state : null,
      );
      const moved =
        [...places].some(([file, box]) => {
          const was = state.places.get(file);
          return was !== undefined && (was.x !== box.x || was.y !== box.y);
        }) ||
        [...livePlaces].some(([id, box]) => {
          const was = state.livePlaces.get(id);
          return was !== undefined && (was.x !== box.x || was.y !== box.y);
        });
      const changed = [...heights.keys()].filter(
        (screen) => heights.get(screen) !== state.heights.get(screen),
      );
      if (!moved) {
        set({ heights });
        keepFit(changed);
        return;
      }
      const view = viewHolding(state, heights, places);
      if (view !== null) {
        // What is in view stands still: the view moves with it, and nothing glides.
        clearTimeout(glidingTimer);
        set({ heights, places, livePlaces, view, gliding: false });
        if (fitKept !== null) fitKept = { ...fitKept, view };
        keepFit(changed);
        return;
      }
      // Seen, the rows glide to their new places; before the canvas is shown they stand there.
      if (state.shown) glide();
      set({ heights, places, livePlaces });
      keepFit(changed);
    };

    /** The opening settles once it stood shown, opened, with nobody drawing and nothing to take in. */
    const settle = () => {
      const state = get();
      if (settled || !state.shown || !opened) return;
      settled = !(state.hands.length > 0 && turnScreens.length > 0) && turnMade === null;
    };

    /** The pages whose height nobody has measured yet. */
    const unmeasured = (): ReadonlySet<string> => {
      const { screens, heights } = get();
      return new Set(screens.filter((screen) => !heights.has(screen)));
    };

    /**
     * The person's fit, untouched since: screens that measure their height only once they are seen
     * (out of view a page sleeps) are fitted as they turn out, so the first press is as right as a
     * second one would be. A page it had measured changing (a width typed, a Mate's write) makes
     * the view the person's: it stays.
     */
    const keepFit = (changed: ReadonlyArray<string>) => {
      const kept = fitKept;
      if (kept === null || changed.length === 0) return;
      const state = get();
      // The fit may still be gliding there: it goes on to where the pages now say.
      const going = glidingTo === kept.view;
      if (
        state.viewOwner !== "fit" ||
        (state.view !== kept.view && !going) ||
        changed.some((screen) => !kept.unmeasured.has(screen))
      ) {
        fitKept = null;
        if (state.viewOwner === "fit") set({ viewOwner: "person" });
        return;
      }
      const box = kept.box();
      const view = viewMove({
        owner: "fit",
        cause: "measured",
        aims: box ? [viewToFit(box, kept.upTo)] : [],
        now: kept.view,
      });
      if (view === null) return;
      fitKept = { ...kept, view };
      if (going) easeView(view, ZOOM_GLIDE_MS);
      else set({ view });
    };

    /**
     * The pages always take their true places as their heights come in; what stays still is the
     * view, tied to the page in its middle, as a browser holds its scroll when something above
     * grows: the view moves by as much as that page moved, in the same frame, so nothing in view
     * moves on the screen and the order is the true one. Null when that page did not move, or when
     * a page in view that had measured changed itself (a width typed, a Mate's write): then the
     * rows glide.
     */
    const viewHolding = (
      state: DesignSessionState,
      heights: ReadonlyMap<string, number>,
      places: ReadonlyMap<string, Box>,
    ): CanvasView | null => {
      const seen = state.screens.filter((screen) => screenInView(state, screen));
      const again = seen.some(
        (screen) => state.heights.has(screen) && state.heights.get(screen) !== heights.get(screen),
      );
      if (again) return null;
      const { view, viewport, insetLeft, insetRight } = state;
      const middle = {
        x: ((insetLeft + viewport.width - insetRight) / 2 - view.x) / view.zoom,
        y: (viewport.height / 2 - view.y) / view.zoom,
      };
      const away = (box: Box) =>
        Math.hypot(
          Math.max(box.x - middle.x, 0, middle.x - box.x - box.width),
          Math.max(box.y - middle.y, 0, middle.y - box.y - box.height),
        );
      // The page the person is working on holds still first: their own edit never slides it.
      const anchor = seen
        .flatMap((screen) => {
          const was = screenBox(state, screen);
          const now = places.get(screen);
          return was && now ? [{ screen, was, now }] : [];
        })
        .toSorted((a, b) =>
          a.screen === workedOn ? -1 : b.screen === workedOn ? 1 : away(a.was) - away(b.was),
        )[0];
      if (!anchor) return null;
      const dx = anchor.now.x - anchor.was.x;
      const dy = anchor.now.y - anchor.was.y;
      if (dx === 0 && dy === 0) return null;
      return { ...view, x: view.x - dx * view.zoom, y: view.y - dy * view.zoom };
    };

    /** The element a field writes in, by its id, while somebody else's deletion keeps it away. */
    let typedAway: { readonly typing: number; readonly id: string } | null = null;
    /** Shows the files; screens, places and the selection follow. */
    /**
     * The words being typed stay with their element, never with its number, which the next one
     * takes when it goes; its box goes with it until the frame measures anew.
     */
    const followTyping = (
      files: ReadonlyMap<string, DesignText>,
      byMe: boolean,
    ): Pick<DesignSessionState, "editingText" | "boxes"> => {
      const { editingText, boxes, files: before } = get();
      const stays = { editingText, boxes };
      if (editingText === null || editingText.gone === "mine") return stays;
      const [wasFile, nowFile] = [before.get(editingText.screen), files.get(editingText.screen)];
      if (wasFile === undefined || (nowFile !== undefined && samePage(wasFile, nowFile)))
        return stays;
      const was = wasFile.text;
      const now = nowFile?.text;
      const [own, inner] = editingText.node.split("/");
      const named = (node: NodeId) => (inner === undefined ? node : `${node}/${inner}`);
      if (editingText.gone === "theirs") {
        // Brought back while the field is still open (the deletion taken back): written in again,
        // found by its id alone.
        const page = files.get(editingText.screen);
        const order = page === undefined ? [] : elementOrder(treeOf(page.text));
        const back =
          typedAway?.typing === editingText.id && page?.ids?.length === order.length
            ? order[page.ids.indexOf(typedAway.id)]
            : undefined;
        if (back === undefined) return stays;
        typedAway = null;
        const { id, screen, at } = editingText;
        return {
          editingText: { id, screen, node: named(back), ...(at === undefined ? {} : { at }) },
          boxes,
        };
      }
      // By the element's id: a line deleted is gone, never the next one alike; by both pages' ids
      // where it has none (`followAcross`).
      const nowIds = nowFile?.ids;
      const nowOrder = now === undefined ? [] : elementOrder(treeOf(now));
      const followed =
        now === undefined
          ? undefined
          : editingText.element !== undefined && nowIds?.length === nowOrder.length
            ? nowOrder[nowIds.indexOf(editingText.element)]
            : followAcross(
                { tree: treeOf(was), ids: before.get(editingText.screen)?.ids },
                { tree: treeOf(now), ids: files.get(editingText.screen)?.ids },
                [own!],
              ).get(own!);
      if (followed === undefined) {
        const ids = before.get(editingText.screen)?.ids;
        const order = elementOrder(treeOf(was));
        const id = ids?.length === order.length ? ids[order.indexOf(own!)] : undefined;
        typedAway = byMe || id === undefined ? null : { typing: editingText.id, id };
        return { editingText: { ...editingText, gone: byMe ? "mine" : "theirs" }, boxes };
      }
      const node = named(followed);
      if (node === editingText.node) return stays;
      const { [editingText.node]: box, ...rest } = boxes.get(editingText.screen) ?? {};
      return {
        editingText: { ...editingText, node },
        boxes:
          box === undefined
            ? boxes
            : new Map(boxes).set(editingText.screen, { ...rest, [node]: box }),
      };
    };

    /** An offer stands until its own thing changes again, or is back by another way. */
    const stillOffered = (files: ReadonlyMap<string, DesignText>) => {
      const { offers, files: before } = get();
      const left = offers.filter((offer) => {
        if (standsAgain(offer, files)) return false;
        const { change } = offer;
        return (
          files.get(change.file)?.text === before.get(change.file)?.text || bringsBack(offer, files)
        );
      });
      return left.length === offers.length ? offers : left;
    };

    const show = (
      told: ReadonlyMap<string, DesignText>,
      extra: Partial<DesignSessionState> = {},
      /** What changed is the person's own step: a line it takes away is theirs to know of. */
      own = false,
    ) => {
      shownReal = told;
      for (const file of told.keys()) everNamed.add(file);
      const before = get();
      const typing = followTyping(told, own);
      // The page under her open field taken away by somebody else stands on as it was, until she
      // leaves the field (`pageHeld`).
      const field = typing.editingText;
      const kept = field === null ? undefined : before.files.get(field.screen);
      const pageHeld =
        field !== null &&
        field.gone === "theirs" &&
        kept !== undefined &&
        (!told.has(field.screen) ||
          (before.pageHeld === field.screen &&
            (told.get(field.screen) === kept ||
              // Another make under its name (an agent's new page): hers stands until she leaves.
              !sameMake(makeOf(kept.made), makeOf(told.get(field.screen)?.made)))))
          ? field.screen
          : null;
      // Held as it stood, named by the hand that took it away, as its Mate tells it; none known:
      // nobody's name (`changedBy`).
      // The pages agents are writing stand as their pictures so far (`pictureNow`); none on the
      // page under her field, held or not (`personOn`).
      const files = withPictures(
        pageHeld === null
          ? told
          : new Map(told).set(pageHeld, {
              ...kept!,
              by: "project",
              who: latest.removedBy?.get(pageHeld)?.who ?? [],
            }),
      );
      const offers = stillOffered(told);
      const manifestNow = heldIn(
        readManifest(files.get("design.json")?.text ?? null),
        before.manifest,
        pageHeld,
      );
      const pages = manifestNow.pages;
      const page = extra.page !== undefined ? extra.page : before.page;
      const screens = [
        ...screensOnPage(
          [...files.keys()]
            .filter((file) => designFileKind(file) === "screen")
            .toSorted((a, b) => a.localeCompare(b)),
          pages,
          pages.some((each) => each.name === page) ? page : null,
        ),
        // An open component stands beside the screens as a card: drawn, placed and edited as one.
        ...(extra.openParts ?? before.openParts).filter((file) => files.has(file)),
      ];
      // A new page being written stands in the row its Mate would give it (`DesignWriting.place`).
      const manifest = withPictureRows(manifestNow);
      // A screen that names its height stands exactly that tall, at once and for everyone: its
      // frame would measure no less than it stood before. One that stops naming it measures anew.
      const heights = new Map(before.heights);
      const theme = files.get("theme.css")?.text ?? null;
      for (const file of screens) {
        const now = files.get(file)!;
        const { text } = now;
        const was = before.files.get(file);
        const ownBefore = was === undefined ? null : treeOfFile(was).head.height;
        const head = treeOfFile(now).head;
        if (head.height !== null) heights.set(file, head.height);
        // Back to as tall as it holds: what its frame last measured of it, the frame not asked to
        // measure again (it reports a height only when it changes, and it had not).
        else if (ownBefore !== null) {
          const content = lastMeasured(latest.path, file);
          if (content === undefined) heights.delete(file);
          else heights.set(file, standingHeight(head, file, content));
        }
        // Not measured on this canvas yet: as tall as it measured last with this text, so its
        // rows stand where they will stay from the first frame.
        else if (!heights.has(file)) {
          const known = measuredFor(latest.path, file, text, theme);
          if (known !== undefined) heights.set(file, standingHeight(head, file, known));
        }
      }
      const { places, livePlaces } = placeAll(
        files,
        screens,
        manifest,
        heights,
        (extra.working ?? before.working) ? before : null,
      );
      let selection = extra.selection ?? before.selection;
      // The chosen elements' looks go with their names: a choice named anew is the same choice,
      // measured as it was until its frame measures it again (the side sheet never waits on it).
      let looks = extra.looks ?? before.looks;
      if (extra.selection === undefined && selection.kind === "nodes") {
        const held = selection;
        selection = followChoice(held, before.files, files);
        const [was, now] = [before.files.get(held.screen), files.get(held.screen)];
        if (selection !== held && was !== undefined && now !== undefined && !samePage(was, now)) {
          const followed = followAcross(
            { tree: treeOf(was.text), ids: was.ids },
            { tree: treeOf(now.text), ids: now.ids },
            looks.map((look) => look.node),
          );
          looks = looks.flatMap((look) => {
            const node = followed.get(look.node);
            return node === undefined ? [] : [{ ...look, node }];
          });
        }
      } else if (extra.selection === undefined && selection.kind === "screens") {
        // The same choice stays the same object: a new one reads as a new pick, and brings the
        // properties to the front over the history.
        const screensLeft = selection.screens.filter((file) => files.has(file));
        if (screensLeft.length < selection.screens.length)
          selection =
            screensLeft.length > 0 ? { ...selection, screens: screensLeft } : NOTHING_SELECTED;
      }
      selection = thingsChosen(files, selection);
      // What the pointer rests on stays pointed at as the page changes, followed as a choice is (an
      // agent's write keeps its elements' names), else the page itself is; its frame, drawn anew, is
      // asked again where the pointer rests (`useCanvasHands`). Cleared, it blinked at each write.
      const hover = followHover(before.hover, before.files, files);
      // The agent's turn ended: what stood still while it worked settles, in one glide.
      const settles =
        before.shown &&
        before.working &&
        !(extra.working ?? before.working) &&
        [...places].some(([file, box]) => {
          const was = before.places.get(file);
          return was !== undefined && (was.x !== box.x || was.y !== box.y);
        });
      if (settles) glide();
      if (
        [...places].some(([file, box]) => {
          const was = before.places.get(file);
          return was !== undefined && (was.x !== box.x || was.y !== box.y);
        })
      )
        extra = { ...extra, ...fitEnds() };
      set({
        ...typing,
        offers,
        drawnBy: own ? "hand" : "write",
        ...extra,
        files,
        screens,
        manifest,
        heights,
        places,
        livePlaces,
        selection,
        looks,
        hover,
        pageHeld,
        ...(samePictured(before.pictured) ? {} : { pictured: new Set(shownPictures.keys()) }),
      });
    };

    /**
     * Each page an agent's call is writing, as it is shown now: its text so far cut after its last
     * whole element (`pageSoFar`), over the page it rewrites (`pictureOver`); the theme once whole.
     */
    let shownPictures = new Map<string, string>();
    /** The files as they really stand, last shown: what the pictures stand over. */
    let shownReal: ReadonlyMap<string, DesignText> = new Map();
    const samePictured = (was: ReadonlySet<string>) =>
      was.size === shownPictures.size && [...was].every((file) => shownPictures.has(file));
    const withPictures = (real: ReadonlyMap<string, DesignText>) => {
      if (shownPictures.size === 0) return real;
      const files = new Map(real);
      for (const [file, text] of shownPictures)
        files.set(file, { file, text, revision: `picture:${picturing.get(file)?.call ?? ""}` });
      return files;
    };
    const withPictureRows = (manifest: DesignManifest): DesignManifest => {
      const rows = [...picturing].flatMap(([file, held]) =>
        held.place === null ||
        !shownPictures.has(file) ||
        manifest.rows[file] !== undefined ||
        manifest.places[file] !== undefined
          ? []
          : [[file, held.place] as const],
      );
      return rows.length === 0
        ? manifest
        : { ...manifest, rows: { ...manifest.rows, ...Object.fromEntries(rows) } };
    };
    /** Whether the person works on a page now, or has things of theirs on it: no picture covers it. */
    const personOn = (state: DesignSessionState, file: string): boolean =>
      (state.selection.kind === "nodes" && state.selection.screen === file) ||
      (state.selection.kind === "screens" && state.selection.screens.includes(file)) ||
      state.editingText?.screen === file ||
      (state.drag !== null && "screen" in state.drag && state.drag.screen === file) ||
      pending.some(({ step }) => step.file === file) ||
      [...heard.values()].some(({ step }) => step.file === file) ||
      work.holds(file);
    const endComing = (files: Iterable<string>) => {
      const state = get();
      const coming = new Set(state.assetsComing);
      const standIns = new Map(state.standIns);
      for (const file of files) {
        clearTimeout(comingUntil.get(file));
        comingUntil.delete(file);
        coming.delete(file);
        standIns.delete(file);
      }
      set({ assetsComing: coming, standIns });
    };
    const heardPictures = (
      before: string | null,
      after: string,
      assets: DesignSource["assets"],
    ) => {
      const held = (file: string) => assets.has(file);
      // What a picture is drawn as now: itself, the one standing in for it, a photo's older state.
      const drawnAs = (file: string) =>
        held(file) ? file : (get().standIns.get(file) ?? standInFor(file, assets.keys()));
      const { coming, standIns } = picturesComing(before, after, held, drawnAs);
      if (coming.length === 0) return;
      const state = get();
      const nextComing = new Set(state.assetsComing);
      const nextStandIns = new Map(state.standIns);
      for (const file of coming) {
        nextComing.add(file);
        const stand = standIns.get(file);
        if (stand !== undefined) nextStandIns.set(file, stand);
        clearTimeout(comingUntil.get(file));
        comingUntil.set(
          file,
          setTimeout(() => endComing([file]), COMING_MS),
        );
      }
      set({ assetsComing: nextComing, standIns: nextStandIns });
    };
    /**
     * The pictures as the pages being written, the files and the person's work stand now; true
     * where what is shown changed. A picture begins with its call's first words of a page the
     * person is not on, grows a few times a second at most, and ends where its file stands anew
     * (no dip: the file stands where the picture stood), its call failed, the person set to work
     * on the page, or its call ended a while ago and its file never came.
     */
    const pictureNow = (): boolean => {
      clearTimeout(pictureTimer);
      pictureTimer = undefined;
      const state = get();
      const told = writingHeard?.now();
      const pages = told?.told === true ? told.pages : NO_PAGES;
      if (pages.size === 0 && picturing.size === 0) return false;
      const now = performance.now();
      let wake = Infinity;
      const next = new Map<string, string>();
      const end = (file: string, done: boolean) => {
        const held = picturing.get(file);
        if (held === undefined) return;
        held.release();
        picturing.delete(file);
        if (done) picturesDone.add(`${held.call}\u0000${file}`);
      };
      for (const file of picturing.keys()) if (!pages.has(file)) end(file, false);
      for (const [file, page] of pages) {
        const kind = designFileKind(file);
        const real = confirmed.get(file)?.text ?? null;
        let held = picturing.get(file);
        if (held !== undefined && held.call !== page.call) {
          end(file, false);
          held = undefined;
        }
        if (picturesDone.has(`${page.call}\u0000${file}`)) continue;
        // Its file came: the file stands where the picture stood.
        if (held !== undefined && real !== held.fileAt) {
          end(file, true);
          continue;
        }
        if (page.ended === "failed" || personOn(state, file)) {
          end(file, true);
          continue;
        }
        if (held === undefined) {
          if (page.ended !== null) continue;
          if (kind === "screen") {
            // Its frame opens on the page as it stands (a new one on its empty body) and draws
            // the picture in; its writer's hand walks it, as it walks the file.
            const opensOn = real ?? shellOf(page.text);
            if (opensOn !== null && !state.framed.includes(file) && !unseen.has(file))
              unseen.set(file, opensOn);
            const writer = whoWrote(latest.hands, file);
            if (writer !== null) {
              lastWriter.set(file, writer.id);
              if (writer.screen !== file)
                claims.set(writer.id, { screen: file, over: writer.screen });
            }
          }
          held = {
            call: page.call,
            fileAt: real,
            endedAt: null,
            cut: null,
            at: -Infinity,
            place: real === null ? page.place : null,
            release: kind === "screen" ? state.keepAwake(file) : () => {},
          };
          picturing.set(file, held);
        }
        if (page.ended === "written") {
          held.endedAt ??= now;
          if (now - held.endedAt >= PICTURE_ENDED_WAITS_MS) {
            console.warn("design: a page written by an agent did not come in time", {
              design: latest.path,
              file,
              waitedMs: PICTURE_ENDED_WAITS_MS,
            });
            end(file, true);
            continue;
          }
          wake = Math.min(wake, held.endedAt + PICTURE_ENDED_WAITS_MS);
        }
        // A few times a second at most: each is a page drawn anew in its frame.
        if (now - held.at >= PICTURE_EVERY_MS) {
          const cut =
            kind === "theme"
              ? page.whole
                ? page.text
                : null
              : real === null
                ? (pageSoFar(page.text) ?? shellOf(page.text))
                : ((soFar) => (soFar === null ? null : pictureOver(soFar, real)))(
                    pageSoFar(page.text),
                  );
          if (cut !== null && cut !== held.cut) {
            held.cut = cut;
            held.at = now;
          }
        } else wake = Math.min(wake, held.at + PICTURE_EVERY_MS);
        if (held.cut !== null) next.set(file, held.cut);
      }
      const changed =
        next.size !== shownPictures.size ||
        [...next].some(([file, cut]) => shownPictures.get(file) !== cut);
      shownPictures = next;
      if (wake !== Infinity) pictureTimer = setTimeout(drawPictures, Math.max(0, wake - now));
      return changed;
    };
    /** The pictures drawn anew where they changed. */
    const drawPictures = () => {
      if (pictureNow()) show(shownReal);
    };
    // The person setting to work on a page takes its picture away at once.
    api.subscribe((now, before) => {
      if (
        now.pictured.size > 0 &&
        (now.selection !== before.selection ||
          now.drag !== before.drag ||
          now.editingText !== before.editingText)
      )
        drawPictures();
    });

    /** Records a change for undo; answers its id. */
    /** The pages a choice is named in, as the canvas shows them now (`chosenOn`). */
    const chosenOnOf = (selection: CanvasSelection): Pick<DesignChange, "chosenOn"> => {
      if (selection.kind !== "nodes") return {};
      const { files } = get();
      const screens = [selection.screen, ...(selection.also ?? []).map((one) => one.screen)];
      return {
        // Its text and ids alone, never the file itself: what the canvas keeps with a file (its
        // tree, its ids by place) goes with it, not with every change on the stack.
        chosenOn: new Map(
          screens.flatMap((screen) => {
            const file = files.get(screen);
            return file === undefined
              ? []
              : [
                  [
                    screen,
                    {
                      file: file.file,
                      revision: file.revision,
                      text: file.text,
                      ...(file.ids === undefined ? {} : { ids: file.ids }),
                    },
                  ] as const,
                ];
          }),
        ),
      };
    };
    /** The person's own last change on the stack, while nothing of theirs came after it. */
    let lastOwn: number | null = null;
    /**
     * The change on the stack this one goes on with, as one act; undefined where it is an act of
     * its own. `named`: its run was named where its act began (a held key), so no pause ends it.
     */
    const goesOnWith = (
      change: Omit<DesignChange, "id" | "at" | "files"> & {
        readonly files: ReadonlyArray<{ readonly file: string }>;
      },
      named = false,
    ): DesignChange | undefined => {
      const { undo } = get();
      const now = Date.now();
      const mine = change.by === "You";
      // A run (a held arrow, typing) is one act of the person's: it joins their own last change,
      // though somebody else's came in between, while nothing else of theirs did (`lastOwn`).
      const own = mine ? undo.find((one) => one.id === lastOwn) : undefined;
      const last =
        mine && (change.run !== undefined || change.typing !== undefined) ? own : undo.at(-1);
      const sameFiles =
        last !== undefined &&
        last.files.length === change.files.length &&
        last.files.every(({ file }, at) => change.files[at]?.file === file);
      return last !== undefined &&
        sameFiles &&
        last.by === change.by &&
        last.agent === change.agent &&
        (last.by === "You"
          ? (change.typing !== undefined && last.typing === change.typing) ||
            (change.run !== undefined &&
              last.run === change.run &&
              (named || now - last.at < RUN_MS))
          : now - last.at < ONE_CHANGE_MS && change.files.length === 1)
        ? last
        : undefined;
    };
    /** `last`: the change it goes on with (`goesOnWith`). */
    const record = (
      change: Omit<DesignChange, "id" | "at">,
      last: DesignChange | undefined,
    ): number => {
      const { undo, selection } = get();
      const now = Date.now();
      const mine = change.by === "You";
      if (last !== undefined) {
        const merged: DesignChange = {
          ...last,
          at: now,
          files: last.files.map((one, at) => ({ ...one, after: change.files[at]!.after })),
          // The run's steps, each once: a joined step keeps its stamp.
          ...(last.steps === undefined && change.steps === undefined
            ? {}
            : {
                steps: [...(last.steps ?? []), ...(change.steps ?? [])].filter(
                  (stamp, at, all) =>
                    all.findIndex((one) => stampKey(one) === stampKey(stamp)) === at,
                ),
              }),
        };
        // Joined back to where it began (a text made and left empty, a run of nudges there and
        // back), it changed nothing: no step stands for it.
        const none = merged.files.every(({ before, after }) => before === after);
        set({
          undo: none
            ? undo.filter((one) => one.id !== merged.id)
            : undo.map((one) => (one.id === merged.id ? merged : one)),
          ...(mine ? { redo: [] } : {}),
        });
        return merged.id;
      }
      const id = ++changeId;
      if (mine) lastOwn = id;
      const chosen = mine ? { chosen: selection, ...chosenOnOf(selection) } : {};
      // A step of the person's own ends what they took back; somebody else's drawing does not.
      set({
        undo: [...undo, { ...change, ...chosen, id, at: now }].slice(-HISTORY_HELD),
        ...(mine ? { redo: [] } : {}),
      });
      return id;
    };

    /**
     * New screens of the person's called otherwise since somebody else's took their names: what is
     * open, selected, on its way or to be taken back goes with each, and nothing of it to the other.
     */
    const followNames = (told: Iterable<DesignText>) => {
      for (const { file, was } of told) {
        const mine = was === undefined || confirmed.has(file) ? undefined : confirmed.get(was);
        if (was === undefined || mine === undefined) continue;
        confirmed.delete(was);
        confirmed.set(file, mine);
        work.renamed(was, file);
        const named = (screen: string) => (screen === was ? file : screen);
        const moved = <V>(map: ReadonlyMap<string, V>) =>
          new Map([...map].map(([screen, value]) => [named(screen), value]));
        const steps = (changes: ReadonlyArray<DesignChange>) =>
          changes.map((change) => ({
            ...change,
            files: change.files.map((one) => ({ ...one, file: named(one.file) })),
          }));
        // Its steps follow it, those the Mate holds for an undo too: a file made by one of them is
        // made under the name it has now, and an undo of one goes to the page where it stands.
        const renamed = (step: OpStep): OpStep =>
          step.file === was
            ? {
                ...step,
                file,
                ops: step.ops.map((op) =>
                  op.op === "make" && op.file === was ? { ...op, file } : op,
                ),
              }
            : step;
        // An entry not on it stays the same object: what is on its way is known by it (`batch`).
        pending = pending.map((one) =>
          one.step.file === was ? { ...one, step: renamed(one.step) } : one,
        );
        for (const [key, step] of kept) if (step.file === was) kept.set(key, renamed(step));
        const { selection, editingText, offers, ...now } = get();
        set({
          files: moved(now.files),
          heights: moved(now.heights),
          boxes: moved(now.boxes),
          ownTexts: moved(now.ownTexts),
          undo: steps(now.undo),
          redo: steps(now.redo),
          editingText: editingText && { ...editingText, screen: named(editingText.screen) },
          offers: offers.map((offer) => ({
            ...offer,
            change: { ...offer.change, file: named(offer.change.file) },
          })),
          selection:
            selection.kind === "screens"
              ? { ...selection, screens: selection.screens.map(named) }
              : selection.kind === "nodes"
                ? { ...selection, screen: named(selection.screen) }
                : selection,
        });
      }
    };

    /** Every change of the person's own goes through here, an undo and a redo too: it is theirs. */
    /** The row the screens last made here went in, and when: screens made together share it. */
    let openRow: Parameters<typeof rowArrivals>[0]["open"] = null;
    /**
     * The row of the screens these ops make with neither a place nor a row, as one more op on
     * design.json (`rowArrivals`, the rule the Mate gives its own screens a row by): a screen a
     * person makes or brings in stands at once where it stays.
     */
    const rowsOf = (
      made: ReadonlyArray<PendingStep>,
      files: ReadonlyMap<string, DesignText>,
    ): string | null => {
      const known = get().files;
      const screens = new Set(
        made.flatMap(({ step: { file } }) =>
          designFileKind(file) === "screen" && !known.has(file) && files.has(file) ? [file] : [],
        ),
      );
      if (screens.size === 0) return null;
      const text = files.get(MANIFEST_FILE)?.text ?? null;
      const arrived = rowArrivals({
        files: [...files.keys()].filter((file) => designFileKind(file) === "screen"),
        manifest: readManifest(text),
        open: openRow,
        now: Date.now(),
        came: screens,
      });
      // The new screens' rows, and those of screens that stood with none, where they stood.
      const rows = arrived.rows;
      if (Object.keys(rows).length === 0) return null;
      openRow = arrived.open;
      const manifest = readManifest(text);
      return writeManifest(text, { ...manifest, rows: { ...manifest.rows, ...rows } });
    };
    /** The person's new steps, shown at once, kept in the browser and sent. */
    const queue = (
      made: ReadonlyArray<PendingStep>,
      /** What goes with the step, said of the files as they stand with it laid where it depends on them. */
      extra:
        | Parameters<typeof show>[1]
        | ((files: ReadonlyMap<string, DesignText>) => Parameters<typeof show>[1]) = {},
    ) => {
      const from = pending.length;
      workedOn =
        made.find(({ step }) => designFileKind(step.file) === "screen")?.step.file ?? workedOn;
      pending = [...pending, ...made];
      let folded = fold();
      const rowed = rowsOf(made, folded.files);
      if (rowed !== null) {
        const manifest = folded.files.get(MANIFEST_FILE);
        const at = stampNow();
        const ops = fileOps(
          MANIFEST_FILE,
          manifest === undefined ? null : idText(manifest),
          rowed,
          at,
        );
        if (ops.length > 0) {
          const change = made[0]?.change;
          pending = [
            ...pending,
            {
              step: { ...at, file: MANIFEST_FILE, ops },
              ...(change === undefined ? {} : { change }),
            },
          ];
          // The row is the new screen's own: one undo of the change that made the screen takes
          // it back with it.
          if (change !== undefined)
            set({
              undo: get().undo.map((one) =>
                one.id === change ? { ...one, steps: [...(one.steps ?? []), at] } : one,
              ),
            });
          folded = fold();
        }
      }
      const { files } = folded;
      const before = get().files;
      const ownTexts = new Map(get().ownTexts);
      for (const file of new Set(made.map(({ step }) => step.file))) {
        const text = files.get(file)?.text;
        work.changed(file, before.get(file)?.text ?? null, text ?? null, Date.now());
        for (const { step } of made)
          if (step.file === file)
            work.stepped(file, { key: stampKey(step), ops: step.ops }, files.get(file), Date.now());
        if (text === undefined) ownTexts.delete(file);
        else if (designFileKind(file) === "screen") ownTexts.set(file, text);
      }
      show(files, { ...(typeof extra === "function" ? extra(files) : extra), ownTexts }, true);
      const told = pending.slice(from).map(({ step }) => step);
      for (const listener of stepEars) listener(told);
      keepUnsent();
      void flush();
    };

    let againTimer: ReturnType<typeof setTimeout> | undefined;
    const sendAgain = () => {
      clearTimeout(againTimer);
      againTimer = setTimeout(() => void flush(), SEND_AGAIN_MS);
    };
    /**
     * Sends the unsent steps, each file's with the text they make, until the Mate holds them
     * (`took`); kept in the browser meanwhile.
     */
    /**
     * The Mate's state this canvas had a file in, as it sends its steps: a page named apart in a
     * later one takes them where it went (`DesignFileEdit.told`).
     */
    const told = (file: string): { told?: number } => {
      const at = Math.max(answered.get(file) ?? -1, latest.versions?.get(file) ?? -1);
      return at < 0 ? {} : { told: at };
    };
    const flush = async (): Promise<void> => {
      if (writing || pending.length === 0) return;
      // The Mate is away: the edits wait, shown and undoable, until it is back (`sync`).
      if (get().sourceState !== "live") {
        if (!get().heldForMate) set({ heldForMate: true });
        return;
      }
      writing = true;
      set({ writing: true });
      try {
        while (pending.length > 0) {
          const { files: shown } = fold(false);
          const batch = pending;
          const touched = new Set(batch.map(({ step }) => step.file));
          const edits: DesignEdit[] = [...touched].map((file) => ({
            file,
            // What the text is folded on (an old Mate writes it over that, or answers a conflict).
            base:
              (waitingOn.has(file) ? waitingOn.get(file) : confirmed.get(file))?.revision ?? null,
            text: shown.get(file)?.text ?? null,
            steps: batch.flatMap(({ step }) =>
              step.file === file ? [{ seat: step.seat, clock: step.clock, ops: step.ops }] : [],
            ),
            ...told(file),
          }));
          for (const { step } of batch)
            if (!everSent.has(stampKey(step)))
              everSent.set(stampKey(step), confirmed.get(step.file));
          const answer = await latest.write(edits);
          if (answer.kind !== "failed")
            for (const { file } of answer.files)
              answered.set(file, Math.max(answered.get(file) ?? 0, answer.version));
          if (answer.kind === "failed") {
            // Not written, whatever the reason (a lost link, a Mate updating or starting): the
            // steps stand, kept, and wait quietly; they go again soon, or as the Mate speaks next.
            set({ heldForMate: true });
            if (answer.again === true) sendAgain();
            break;
          }
          followNames(answer.files);
          // A file where a step made meanwhile still waits keeps the steps just taken shown on
          // the page the waiting ones stand on (they go again with them; a Mate takes a step once).
          const stillWaiting = new Set(
            pending
              .filter((one) => !batch.includes(one) && waitingOn.has(one.step.file))
              .map(({ step }) => step.file),
          );
          for (const file of answer.files) {
            noteLetGo(file.file, confirmed.get(file.file), file);
            confirmed.set(file.file, file);
          }
          if (answer.kind === "written") {
            for (const file of touched) {
              if (answer.files.some((f) => f.file === file)) continue;
              noteLetGo(file, confirmed.get(file), undefined);
              confirmed.delete(file);
            }
            const took = new Set(answer.took.map(stampKey));
            for (const { step } of batch)
              if (took.has(stampKey(step))) {
                kept.set(stampKey(step), madeAgain.get(stampKey(step)) ?? step);
                heldSteps.add(stampKey(step));
                tookUnshown.set(stampKey(step), madeAgain.get(stampKey(step)) ?? step);
              }
            // A step the Mate would not take (not this Mate's seat) is not kept.
            const refused = batch.filter(({ step }) => !took.has(stampKey(step)));
            pending = pending.filter(
              (one) =>
                !batch.includes(one) ||
                (stillWaiting.has(one.step.file) && took.has(stampKey(one.step))),
            );
            // A step no longer waiting needs no word of the page it was folded on: kept, that
            // page (and all the canvas holds with it) would stand as long as the session.
            const waiting = new Set(pending.map(({ step }) => stampKey(step)));
            for (const key of everSent.keys()) if (!waiting.has(key)) everSent.delete(key);
            if (refused.length > 0) {
              say("Some of what you changed was not kept by your Mate.");
              // The others drew them as heard: the same stamps again with nothing in them.
              const none = refused.map(({ step }) => ({ ...step, ops: [] }));
              for (const listener of stepEars) listener(none);
            }
            keepNamed();
          } else {
            for (const file of answer.removed) {
              noteLetGo(file, confirmed.get(file), undefined);
              confirmed.delete(file);
            }
          }
          const { files } = fold();
          show(files);
          keepUnsent();
        }
        if (pending.length === 0 && get().heldForMate) set({ heldForMate: false });
      } finally {
        writing = false;
        set({ writing: false });
      }
    };

    /** `upTo` the most zoom; `share`, the box's width as a share of the room at most instead. */
    const viewToFit = (box: Box, upTo: number, share = false): CanvasView => {
      const { viewport: whole, insetRight, insetLeft, insetBottom } = get();
      // What floats over an edge is not room to fit into; too narrow for both, the left gives way.
      const left = whole.width - insetRight - insetLeft < 240 ? 0 : insetLeft;
      const viewport = {
        width: Math.max(120, whole.width - insetRight - left),
        height: Math.max(120, whole.height - insetBottom),
      };
      const pad = Math.min(96, Math.max(24, Math.min(viewport.width, viewport.height) * 0.08));
      // The corner bar stands over the top, and a screen's name over its top edge: clear of both;
      // the tools stand over the foot, and ride on a sheet or card that stands there.
      const top = Math.max(pad, CORNER_BAR_CLEAR + SCREEN_NAME_HEIGHT);
      const foot = Math.max(pad, FOOT_TOOLS_CLEAR);
      const zoom = clamp(
        Math.min(
          (viewport.width - pad * 2) / Math.max(1, box.width),
          (viewport.height - top - foot) / Math.max(1, box.height),
          share ? (viewport.width * upTo) / Math.max(1, box.width) : upTo,
        ),
        MIN_ZOOM,
        MAX_ZOOM,
      );
      return {
        zoom,
        x: left + viewport.width / 2 - (box.x + box.width / 2) * zoom,
        y: top + (viewport.height - top - foot) / 2 - (box.y + box.height / 2) * zoom,
      };
    };

    /**
     * What was selected before a change, in the files as they stand once it is taken back: its
     * elements followed from the text they were named in, what is gone left out.
     */
    const chosenAgain = (change: DesignChange): CanvasSelection => {
      const chosen = change.chosen ?? NOTHING_SELECTED;
      const { files } = get();
      if (chosen.kind === "screens") {
        const screens = chosen.screens.filter((file) => files.has(file));
        return screens.length > 0 ? { kind: "screens", screens } : NOTHING_SELECTED;
      }
      // Named in the pages as the canvas showed them then; a change of somebody else's names
      // its pages only as they stood before it.
      const on =
        change.chosenOn ??
        new Map(
          change.files.flatMap(({ file, before }) =>
            before === null ? [] : [[file, { file, revision: "", text: before }] as const],
          ),
        );
      return followChoice(chosen, on, files);
    };

    /** A step of the person's by its stamp: unsent, or taken and kept for an undo. */
    const stepOf = (stamp: StepStamp): OpStep | undefined =>
      kept.get(stampKey(stamp)) ??
      pending.find(({ step }) => step.seat === stamp.seat && step.clock === stamp.clock)?.step;

    /**
     * Takes back one change of the person's own from a stack (⌘Z their newest, a notice's Undo its
     * change), as a new step per file that names the change's steps (SAVES-OPS.md §3): every Mate
     * folds it alike. What it does lands on the other stack, so ⇧⌘Z takes the undo back the same
     * way. Where nothing of it can be taken back, it is said once and nothing is sent.
     */
    const takeBack = (
      from: "undo" | "redo",
      which: (stack: ReadonlyArray<DesignChange>) => number,
    ) => {
      const state = get();
      if (!state.mayEdit) return;
      // Nothing changes under a hand that holds a drag: the undo waits for her to let go (Escape
      // ends the drag). A path being drawn keeps its own undo.
      if (state.drag !== null && state.drag.kind !== "pen") return;
      // An undo or a redo ends a run: what comes after is a new change.
      lastOwn = null;
      const stack = state[from];
      const index = which(stack);
      const change = stack[index];
      if (!change) return;
      const rest = stack.filter((_, at) => at !== index);
      const named = (change.steps ?? []).flatMap((stamp) => {
        const step = stepOf(stamp);
        return step === undefined ? [] : [step];
      });
      const files = [...new Set(named.map(({ file }) => file))];
      const mine = [...kept.values(), ...pending.map(({ step }) => step)];
      // The files where anything of it is taken back here; what is not, the Mate tells
      // (`undoneAgain`).
      const taking = new Set<string>();
      // One undo step per file, by the rules every Mate takes it back by (`undoOf`).
      const undos: PendingStep[] = files.flatMap((file) => {
        const shown = state.files.get(file);
        const now = {
          steps: mine.filter((step) => step.file === file),
          ids: shown === undefined ? new Map<number, string>() : idText(shown).ids,
        };
        const stamp = stampNow();
        const ops = named
          .filter((step) => step.file === file)
          .toReversed()
          .flatMap((step) => {
            const back = undoOf(step, now, stamp.clock);
            if (!("refused" in back)) {
              taking.add(file);
              return back.step.ops;
            }
            // Refused here only for what this page does not show, of a step the Mate has not said
            // it holds: the page may not hold what it stands on yet, and it is on its way.
            if (!heldSteps.has(stampKey(step))) taking.add(file);
            // Sent either way: the Mate, which holds every step, takes it back or tells why not,
            // naming who changed it since. The canvas says nothing of it itself.
            return [{ op: "undo" as const, of: { seat: step.seat, clock: step.clock } }];
          });
        return ops.length === 0 ? [] : [{ step: { ...stamp, file, ops } }];
      });
      if (taking.size === 0) {
        // Nothing of it stands any more to take back: it leaves the stack.
        set(from === "undo" ? { undo: rest } : { redo: rest });
        if (undos.length > 0) queue(undos);
        return;
      }
      const shownBefore = state.files;
      const was = pending;
      pending = [...pending, ...undos];
      const { files: after } = fold();
      pending = was;
      const takenFiles = files.map((file) => ({
        file,
        before: shownBefore.get(file)?.text ?? null,
        after: after.get(file)?.text ?? null,
      }));
      const inverse: DesignChange = {
        id: ++changeId,
        at: Date.now(),
        by: "You",
        // What was chosen, by its elements' ids too: a redo chooses it again whatever others drew.
        chosen: state.selection,
        ...chosenOnOf(state.selection),
        was: change.was ?? {
          by: change.by,
          at: change.at,
          ...(change.agent ? { agent: true } : {}),
          ...(change.who === undefined ? {} : { who: change.who }),
        },
        files: takenFiles,
        steps: undos.map(({ step }) => ({ seat: step.seat, clock: step.clock })),
      };
      set(
        from === "undo"
          ? { undo: rest, redo: [...state.redo, inverse].slice(-HISTORY_HELD) }
          : { redo: rest, undo: [...state.undo, inverse].slice(-HISTORY_HELD) },
      );
      // What moved is seen where it went; a page taken away leaves the view on what stands.
      const placesBefore = state.places;
      queue(undos.map((one) => ({ ...one, change: inverse.id })));
      keepNamed();
      if (change.chosen !== undefined) {
        const chosen = thingsChosen(get().files, chosenAgain(change));
        const where =
          chosen.kind === "screens"
            ? chosen.screens
            : chosen.kind === "nodes"
              ? [chosen.screen, ...(chosen.also ?? []).map((one) => one.screen)]
              : [];
        // Its place comes onto the canvas: the canvas page it is on is shown, a card it is in opens
        // as Go to component opens it (its Close comes back here); on none, nothing is chosen.
        const place = choiceOnCanvas(where, {
          screens: get().screens,
          pages: get().manifest.pages,
        });
        if (place?.page != null) get().setPage(place.page);
        for (const card of place?.cards ?? []) get().openPart(card);
        set({ selection: place === null ? NOTHING_SELECTED : chosen });
      }
      // What the steps it takes back name, and where a deleted piece stood: what comes into sight.
      const touched = new Map<string, Id[]>();
      for (const step of named)
        for (const op of step.ops)
          for (const id of "id" in op && typeof op.id === "string"
            ? [op.id, ...("parent" in op ? [op.parent] : [])]
            : [])
            touched.set(step.file, [...(touched.get(step.file) ?? []), id]);
      void seeTakenBack(inverse.files, placesBefore, touched);
    };

    /**
     * The one rule for what an act shows: any of `box` (world) in sight between the cards and the
     * bars, nothing moves and the zoom stays; out of sight, it comes in by the shortest move at the
     * same zoom (`viewToSee`).
     */
    /**
     * A page's body where the variable dragged now shows on it: the page stands in that value's
     * theme (its own, else the canvas's). Null for any other page.
     */
    const tokenBody = (screen: string, theme = tokenNow?.theme): NodeId | null => {
      const state = get();
      const tree = state.tree(screen);
      if (tree === null || theme === undefined) return null;
      const shown = chosenAround(tree, tree.body, { theme: state.screenTheme }, ["theme"]).theme;
      return shown === theme ? tree.body : null;
    };
    /**
     * Others' dragged values of variables, by who drags: the pages each shows on, and the hold on
     * the frames of those in sight, so a picture follows too.
     */
    const heardTones = new Map<
      string,
      {
        tone: HeardTone;
        pages: ReadonlySet<string>;
        readonly awake: Map<string, () => void>;
        timer: ReturnType<typeof setTimeout> | undefined;
      }
    >();
    /** The pages others' dragged values keep live, for the stage to show their frames over pictures. */
    const showToned = () => {
      const toned = [
        ...new Set([...heardTones.values()].flatMap(({ awake }) => [...awake.keys()])),
      ];
      const was = get().toned;
      if (toned.length !== was.length || toned.some((screen, at) => was[at] !== screen))
        set({ toned });
    };
    /** Their value on one page's frame, as the frame shows others' hands (`carried`); null: gone. */
    const toneOn = (who: string, screen: string, tone: HeardTone | null) => {
      const port = frames.get(screen);
      const body = tone === null ? null : tokenBody(screen, tone.theme);
      port?.post({
        kind: "carried",
        who: `${who}\u0000tone`,
        moves: {},
        looks: tone === null || body === null ? {} : { [body]: { [tone.name]: tone.value } },
        ...(tone?.kept === true ? { landing: TONE_LANDS_MS } : {}),
      });
    };
    const see = (box: Box) => {
      const { view, viewport, insetLeft, insetRight, insetBottom } = get();
      const to = viewToSee(
        view,
        {
          left: insetLeft + SEEN_CLEAR,
          top: CORNER_BAR_CLEAR,
          right: viewport.width - insetRight - SEEN_CLEAR,
          bottom: viewport.height - Math.max(insetBottom, CORNER_BAR_CLEAR),
        },
        box,
      );
      if (!to) return;
      // What the person's own act made comes into sight: the view is theirs from now on.
      if (get().viewOwner !== "person") set({ viewOwner: "person" });
      glideView(to);
    };

    /**
     * What an undo or a redo changed is seen: any of it in sight, nothing moves; else the view
     * glides at its zoom just far enough to bring it in (`viewToSee`).
     */
    const seeTakenBack = async (
      files: DesignChange["files"],
      placesBefore: ReadonlyMap<string, Box>,
      named: ReadonlyMap<string, ReadonlyArray<Id>>,
    ) => {
      const now = get();
      const boxes: Box[] = [];
      for (const [file, place] of now.places) {
        const was = placesBefore.get(file);
        if (was !== undefined && (was.x !== place.x || was.y !== place.y)) {
          const box = screenBox(now, file);
          if (box) boxes.push(box);
        }
      }
      for (const { file, before, after } of files) {
        if (designFileKind(file) !== "screen" || after === null) continue;
        const place = screenBox(now, file);
        if (!place) continue;
        // The elements the steps named, by their ids in the page as it stands: the first that stand.
        const shown = now.files.get(file);
        const order = shown === undefined ? [] : elementOrder(treeOf(shown.text));
        const at = (id: Id) => (id === "body" ? undefined : order[shown?.ids?.indexOf(id) ?? -1]);
        const nodes = before === null ? [] : (named.get(file) ?? []).flatMap((id) => at(id) ?? []);
        // The frame answers once it has the page as it stands after the step.
        const looks = nodes.length > 0 ? ((await frames.get(file)?.looks(nodes)) ?? []) : [];
        if (looks.length === 0) boxes.push(place);
        for (const look of looks) {
          boxes.push({ ...look.box, x: look.box.x + place.x, y: look.box.y + place.y });
        }
      }
      const seen = unionBox(boxes);
      if (seen) {
        see(seen);
        return;
      }
      // Only a page taken away: the view stays, unless nothing stands in it any more; then the
      // nearest page comes into sight.
      const after = get();
      if (after.screens.some((screen) => screenInView(after, screen))) return;
      const { view, viewport } = after;
      const middle = {
        x: (viewport.width / 2 - view.x) / view.zoom,
        y: (viewport.height / 2 - view.y) / view.zoom,
      };
      const nearest = after.screens
        .flatMap((screen) => screenBox(after, screen) ?? [])
        .toSorted(
          (one, two) =>
            Math.hypot(one.x + one.width / 2 - middle.x, one.y + one.height / 2 - middle.y) -
            Math.hypot(two.x + two.width / 2 - middle.x, two.y + two.height / 2 - middle.y),
        )[0];
      if (nearest) see(nearest);
    };

    return {
      path: source.path,
      sourceState: source.state,
      library: source.library ?? null,
      appWrites: source.appWrites ?? null,
      // Drawing goes on while the Mate is away: what is drawn waits and is saved when it is back.
      mayEdit: drawable(source),
      heldForMate: false,
      unkept: false,
      pagesOffered: source.bringPage !== undefined,
      fontsFound: source.findFonts !== undefined,
      // Nothing is read yet: every hand waits until the first files say where.
      hands: NO_PLACED_HANDS,
      unplacedHands: unplaced(source.hands, NO_PLACED_HANDS),
      working: source.hands.length > 0,
      doing: source.doing ?? null,
      making: source.making ?? NO_MAKING,
      files: new Map(),
      assets: source.assets,
      assetsComing: new Set(),
      standIns: NO_STAND_INS,
      screens: [],
      manifest: readManifest(null),
      places: new Map(),
      livePlaces: new Map(),
      heights: options.heights ?? new Map(),
      painted: new Set(),
      live: [],
      framed: [],
      zoomHeld: false,
      moving: new Set(),
      standing: new Set(),
      woken: [],
      previewing: [],
      handLook: null,
      handTone: null,
      toned: [],
      heardFrom: null,
      shown: false,
      openAt: null,
      openLook: null,
      viewport: { width: 800, height: 600 },
      // Where the person left it from the first frame: the bar never says another zoom first.
      view: options.seen?.view ?? { x: 0, y: 0, zoom: options.seen?.look.z ?? 0.25 },
      tool: "move",
      heldTool: null,
      selection: NOTHING_SELECTED,
      hover: null,
      drag: null,
      pulled: new Map(),
      sizing: null,
      editingText: null,
      pageHeld: null,
      offers: [],
      keysHeld: false,
      writeNote: null,
      openNote: null,
      naming: null,
      boxes: new Map(),
      looks: [],
      drawn: new Map(),
      walkingIn: new Set(),
      pictured: new Set(),
      following: null,
      editAsked: 0,
      libraryAsked: false,
      undo: [],
      redo: [],
      notice: null,
      brought: null,
      screenTheme: null,
      groundScheme: "light",
      screenAxes: {},
      cardVariants: {},
      writing: false,
      ownTexts: new Map(),
      drawnBy: "write",
      clashes: source.clashes ?? null,
      taken: [],
      lastChange: null,
      told: [],
      layersOpen: false,
      columnPage: "layers",
      cardFront: "left",
      openParts: [],
      page: options.seen?.page ?? null,
      gliding: false,
      cameFrom: new Map(),
      insetRight: 0,
      insetLeft: 0,
      insetBottom: 0,
      toolsWidth: 0,
      person: null,
      personId: null,
      menu: null,
      viewOwner: "canvas",

      leave: () => {
        mark?.release();
        mark = null;
        clearTimeout(againTimer);
        stopHearing?.();
        stopHearing = null;
        writingHeard = null;
        clearTimeout(pictureTimer);
        for (const held of picturing.values()) held.release();
        picturing.clear();
        for (const timer of comingUntil.values()) clearTimeout(timer);
        comingUntil.clear();
      },
      hearMates: (mates) => {
        matesTold = mates;
        get().sync(latest);
      },
      sync: (next) => {
        // The project's save drawn while its Mate was away gives way to the Mate's own files: what
        // the Mate holds that was never saved comes in as they stand, nobody's change.
        const settles = get().sourceState === "saved" && next.state !== "saved";
        const first = confirmed.size === 0 || settles;
        const back = get().sourceState !== "live" && next.state === "live";
        const toldBefore = confirmed.size === 0 ? NOTHING_TOLD : latest.files;
        // A file whose read was behind was not told by it: the read that reaches the answer's
        // state is taken whatever its bytes.
        const told =
          readBehind.size === 0
            ? toldBefore
            : new Map([...toldBefore].filter(([file]) => !readBehind.has(file)));
        // A file read at an older state than one of our writes was answered with, by the same
        // Mate's run: the answer's text is the newer (the read can come after the answer of a later
        // write), and it stays until the read reaches that state. A Mate started again keeps its
        // seat and numbers its states anew, which a file's number going down says (within a run it
        // never does): by another run, the read is taken as it comes.
        const anew = [...(next.versions ?? [])].some(
          ([file, at]) => at < (latest.versions?.get(file) ?? -1),
        );
        const sameMate =
          latest.order != null &&
          next.order != null &&
          latest.order.seat === next.order.seat &&
          !anew;
        // A word numbered anew may also be one built before the Mate took this canvas's last steps
        // (read anew as it took them): what it took that the word does not hold stays laid over it
        // until a text of the Mate's holds it (`tookUnshown`), so nothing of the person's flickers.
        if (anew)
          for (const [key, step] of kept) {
            const holds = next.files.get(step.file)?.holds;
            if (
              heldSteps.has(key) &&
              holds !== undefined &&
              !holdsStep(holds, step.seat, step.clock) &&
              !letGoStep(holds, step.seat, step.clock)
            )
              tookUnshown.set(key, step);
          }
        const behind = new Map<string, number>();
        for (const [file, at] of answered) {
          const read = next.versions?.get(file);
          if (sameMate && read !== undefined && read < at) behind.set(file, at);
        }
        readBehind = new Set(behind.keys());
        const stoodAt = latest.order;
        latest = next;
        if ((next.writing ?? null) !== writingHeard) {
          stopHearing?.();
          writingHeard = next.writing ?? null;
          stopHearing = writingHeard?.hear(drawPictures) ?? null;
        }
        // What the answers said is in the read now, but where it is behind them.
        answered.clear();
        for (const [file, at] of behind) answered.set(file, at);
        followNames(next.files.values());
        if (assetsKey(next.assets) !== assetsKey(get().assets)) {
          const coming = [...get().assetsComing].filter((file) => !next.assets.has(file));
          for (const file of comingUntil.keys())
            if (next.assets.has(file)) {
              clearTimeout(comingUntil.get(file));
              comingUntil.delete(file);
            }
          const standIns = [...get().standIns].filter(([file]) => !next.assets.has(file));
          set({
            assets: next.assets,
            ...(coming.length === get().assetsComing.size ? {} : { assetsComing: new Set(coming) }),
            ...(standIns.length === get().standIns.size
              ? {}
              : { standIns: standIns.length === 0 ? NO_STAND_INS : new Map(standIns) }),
          });
        }
        const changes: DesignChange["files"][number][] = [];
        // Other Mates' hands, as each tells them: its write here is walked by its hand on that page.
        const theirs = matesHands({
          told: matesTold,
          onCanvas: (screen) => next.files.has(screen),
          nameOf: (screen) => screenNameIn(next.files, screen),
          was: get().hands.filter((hand) => hand.mate !== undefined),
          worn: next.hands.map((hand) => hand.face),
        });
        const byFile = new Map<string, string | null>();
        const whoFile = new Map<string, NonNullable<DesignText["who"]>>();
        /** Files the Mate's own agent wrote: on disk, by no hand and nobody's save. */
        const agents = new Set<string>();
        /** Pages a hand wrote that open on what they showed: kept live for their walk. */
        const drawIn: string[] = [];
        /** Every file that came is of an earlier state the person themself brought back. */
        let broughtByMe = true;
        const taken: Array<DesignSession["taken"][number]> = [];
        const shown = get().files;
        for (const file of new Set([...told.keys(), ...next.files.keys()])) {
          const text = next.files.get(file);
          // What the source has not told anew says nothing: an answered write of ours may stand
          // that it tells in a moment.
          if (toldAlready(told.get(file), text)) continue;
          // Nor does a read behind an answer of ours for the file.
          if (behind.has(file)) continue;
          const now = text?.text ?? null;
          // What the source tells is the Mate's newest (the read takes each file by its number,
          // never an older over a newer): what the person's steps stand on, whatever its bytes.
          const was = confirmed.get(file);
          noteLetGo(file, was, text);
          if (text === undefined) confirmed.delete(file);
          else confirmed.set(file, text);
          // The Mate took the file away: what was heard of it is known to it, and in no text again.
          if (text === undefined)
            for (const one of heard.values())
              if (one.step.file === file) {
                one.went = true;
                heardKnownNow(one.step);
              }
          const made = pageMade.get(file);
          showMake(file, text);
          if ((was?.text ?? null) === now) continue;
          // Another make under its name, heard in the same read as the page's going: the page the
          // person worked on is gone, as if seen gone first: its Mate says another make stands.
          const anew =
            made !== undefined && text !== undefined && !sameMake(made, makeOf(text.made));
          // Whose save or live steps it came in with; a file taken away, whose hand took it.
          const saved = (text === undefined ? next.removedBy?.get(file)?.who : text.who) ?? [];
          // The person at this Mate; their other seat is somebody else's work for the save.
          const mine = (one: (typeof saved)[number]) =>
            one.kind === "person" &&
            one.id === get().personId &&
            (one.mate === undefined || one.mate === latest.order?.seat);
          const themself = saved.length > 0 && saved.every(mine);
          // What stands here already, or the person's own steps told back (the Mate names only
          // them, and no earlier state brought back): nobody else's change.
          if ((shown.get(file)?.text ?? null) === now || (themself && text?.back === undefined))
            continue;
          changes.push({ file, before: was?.text ?? null, after: now });
          if (now !== null && text?.by !== "project")
            heardPictures(was?.text ?? null, now, next.assets);
          // A page a running turn drew that had landed before this canvas read the design (it
          // opened on it): drawn in all the same, once in this window (`drawnHereOnce`). A page
          // only written lately, by a turn that ended, stands as it is.
          const landedBefore =
            first &&
            text !== undefined &&
            text.by === undefined &&
            onAPage(file) &&
            next.hands.some((hand) => !hand.copy && hand.drew?.includes(file) === true) &&
            drawnHereOnce(next.path, file, text.revision);
          // The file on disk is the truth of a write, whatever wrote it: a running turn's hand,
          // unless the server says a person, another Mate or the server itself made it.
          const writer =
            (first && !landedBefore) || text === undefined || text.by !== undefined
              ? null
              : writerOfText(next.hands, file, text.conversation);
          // Another Mate's agent's write: its hand there walks it, as that Mate tells its hands.
          const mate =
            first || text?.by !== "project"
              ? undefined
              : saved.find((one) => one.kind === "mate")?.id;
          const theirWriter =
            mate === undefined
              ? null
              : whoWrote(
                  theirs.filter((hand) => hand.mate === mate),
                  file,
                );
          const drawer = theirWriter ?? writer;
          if (drawer === null) lastWriter.delete(file);
          else {
            lastWriter.set(file, drawer.id);
            // A page with no frame yet gets one while its writer draws it, this Mate's or another's:
            // it opens on what it showed (a new page on its empty body), so the write is drawn in,
            // never shown whole at once.
            const before = shown.get(file)?.text ?? (now === null ? null : emptyPage(now));
            if (
              before !== null &&
              now !== null &&
              onAPage(file) &&
              !get().framed.includes(file) &&
              !unseen.has(file)
            ) {
              unseen.set(file, before);
              drawIn.push(file);
            }
            // Its hand stands on the page its change came to from this change on, until its calls
            // name another: another Mate's too, whose hand it told stood elsewhere or on no page
            // (a call that writes a page names it only once it ends, after its pieces came).
            if (drawer.screen !== file)
              claims.set(drawer.id, { screen: file, over: drawer.screen });
          }
          const lost = work.changedBy(
            file,
            was?.text ?? null,
            anew ? null : (text ?? null),
            Date.now(),
            (step) => heldSteps.has(step),
          );
          // An earlier state brought back whole takes nothing from anybody.
          const asked = text !== undefined && !anew && text.back !== undefined;
          // A write or a page's going the Mate names no hand for (found on disk, nobody's through
          // the server: its agent's, a hand outside the canvas; a page gone in a read that holds no
          // removal) is offered with no author, by the hand the Mate tells writing there where one
          // does: she may have asked for it, but an ask is not told from an accident, and a way
          // back does no harm. Never said as the agent's out of the absence of a name. A
          // conversation's write the Mate names as its own (`who`) is said by that conversation's
          // hand where one stands here, else by the Mate, never by a hand guessed.
          const nameless =
            !first &&
            (text === undefined
              ? saved.length === 0
              : text.by === undefined && text.back === undefined);
          const hand = nameless
            ? (writer ?? (saved.length > 0 ? null : whoWrote(next.hands, file)))
            : null;
          // Offered only where the Mate names another hand than this person's here: a change it names
          // nobody for may be this person's own told back otherwise, and is nobody's to offer. A
          // page another make took the name of went by somebody's hand, named or not.
          const others = [
            ...(anew ? (next.removedBy?.get(file)?.who ?? []) : hand === null ? saved : []),
            ...(hand === null ? [] : [{ kind: "mate" as const, id: hand.name, name: hand.name }]),
          ].filter((one) => !mine(one));
          if (lost !== null && !asked && (others.length > 0 || anew || nameless))
            taken.push({ ...lost, who: others });
          byFile.set(file, writer?.name ?? (saved.length > 0 ? names(saved) : null));
          if (writer) whoFile.set(file, [{ kind: "mate", id: writer.name, name: writer.name }]);
          else if (saved.length > 0) whoFile.set(file, saved);
          if (!writer && saved.length === 0 && text !== undefined && text.by === undefined)
            agents.add(file);
          if (text !== undefined && !(text.back !== undefined && themself)) broughtByMe = false;
        }
        // An undo on its way that the Mate did not take whole, somebody having built since on a
        // thing it takes back that stands here: shown as the Mate made it again at its word, not
        // at the answer. Only this canvas's undos name its steps, whose things ids say apart.
        if (next.clashes != null && next.clashes.seq !== clashesRead) {
          clashesRead = next.clashes.seq;
          for (const { file, kind, id } of next.clashes.list) {
            if (kind !== "since" || id === undefined || !confirmed.get(file)?.ids?.includes(id))
              continue;
            for (const { step } of pending) {
              const key = stampKey(step);
              if (step.file !== file || !everSent.has(key)) continue;
              const was = madeAgain.get(key) ?? step;
              const again = keptBuiltOn(was, new Set([id]), stepOf);
              if (again !== was) madeAgain.set(key, again);
            }
          }
        }
        // Steps the Mate told back stay until it says it holds them: put on again they change
        // nothing (an id stands once), and a step it never took goes again.
        if (next.order !== undefined && next.order !== null)
          clockSeen = Math.max(clockSeen, next.order.clock);
        // A file that came ends the picture that stood for it, in this same drawing.
        pictureNow();
        const { files } = fold();
        const placed = placeHands(
          theirs.length === 0 ? next.hands : [...next.hands, ...theirs],
          get().screens,
        );
        show(files, {
          path: next.path,
          sourceState: next.state,
          mayEdit: drawable(next),
          pagesOffered: next.bringPage !== undefined,
          fontsFound: next.findFonts !== undefined,
          hands: placed,
          working: next.hands.length > 0 || theirs.length > 0,
          unplacedHands: unplaced(
            theirs.length === 0 ? next.hands : [...next.hands, ...theirs],
            placed,
          ),
          doing: next.doing ?? null,
          making: next.making ?? NO_MAKING,
          clashes: next.clashes ?? null,
          ...(taken.length === 0 ? {} : { taken }),
          lastChange:
            stoodAt == null || next.order == null || next.order.clock <= stoodAt.clock
              ? null
              : { from: stoodAt.clock, to: next.order.clock },
          library: next.library ?? null,
          appWrites: next.appWrites ?? null,
        });
        adopt();
        for (const file of drawIn) if (unseen.has(file)) holdDrawingIn(file, DRAWN_IN_HELD_MS);
        const brought = changes
          .map(({ file }) => next.files.get(file))
          .find((file) => file?.back !== undefined);
        if (!first && brought?.back !== undefined)
          set({
            brought: `${names(brought.who ?? [])} brought the design back as it was ${agoWords(brought.back, Date.now(), { style: "sentence" })}.`,
          });
        // Back, or speaking again after it could not take them: what waits goes now.
        if (back || get().heldForMate) void flush();
        // The first files are where the session starts, not a change.
        if (!first && changes.length > 0) {
          const whole = changes.some(({ file }) => next.files.get(file)?.back !== undefined);
          // An earlier state the person brought back is one change of their own: their undo
          // takes it back whole, like anything else they did.
          if (whole && broughtByMe) record({ by: "You", files: changes }, undefined);
          else
            for (const change of changes) {
              const drawn = {
                by: byFile.get(change.file) ?? null,
                ...(whoFile.has(change.file) ? { who: whoFile.get(change.file) } : {}),
                files: [change],
                ...(agents.has(change.file) ? { agent: true as const } : {}),
              };
              record(drawn, goesOnWith(drawn));
            }
        }
        const { following } = get();
        if (following && followedPerson(following) === null) {
          const hand = get().hands.find((h) => h.id === following);
          // Followed before it had a page: the view goes to the page it comes to.
          if (!hand) {
            if (!get().unplacedHands.some((h) => h.id === following)) set({ following: null });
          } else if (hand.screen !== followedScreen) {
            // The view moves when the hand goes to another screen, not with each of its writes.
            followedScreen = hand.screen;
            const box = screenBox(get(), hand.screen);
            if (box) glideView(viewToFit(box, 1));
          }
        }
      },

      setViewport: (viewport, leftBy = 0) => {
        roomKnown = true;
        const { view } = get();
        set(leftBy === 0 ? { viewport } : { viewport, view: { ...view, x: view.x - leftBy } });
      },
      setView: (view) => {
        stopGlide();
        set({
          view: { ...view, zoom: clamp(view.zoom, MIN_ZOOM, MAX_ZOOM) },
          following: null,
          viewOwner: "person",
        });
      },
      panBy: (dx, dy) => {
        stopGlide();
        const { view } = get();
        set({
          view: { ...view, x: view.x + dx, y: view.y + dy },
          following: null,
          viewOwner: "person",
        });
      },
      zoomAt: (at, factor) => {
        stopGlide();
        const { view } = get();
        const zoom = clamp(view.zoom * factor, MIN_ZOOM, MAX_ZOOM);
        const k = zoom / view.zoom;
        set({
          view: { zoom, x: at.x - (at.x - view.x) * k, y: at.y - (at.y - view.y) * k },
          following: null,
          viewOwner: "person",
        });
      },
      zoomTo: (zoom) => {
        const { viewport } = get();
        const from = glidingTo ?? get().view;
        const to = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
        const k = to / from.zoom;
        const at = { x: viewport.width / 2, y: viewport.height / 2 };
        set({ following: null, viewOwner: "person" });
        easeView(
          { zoom: to, x: at.x - (at.x - from.x) * k, y: at.y - (at.y - from.y) * k },
          ZOOM_GLIDE_MS,
        );
      },
      zoomBy: (factor) => get().zoomTo((glidingTo ?? get().view).zoom * factor),
      fit: (boxes, options) => {
        const state = get();
        const all = boxes ?? wholeDesign(state);
        const union = unionBox(all);
        stopGlide();
        // A fit of the whole is fitted again as its unmeasured pages measure; of a part, it is
        // the person's own view at once.
        if (union) {
          const upTo = options?.upTo ?? 1;
          const view = viewToFit(union, upTo);
          set({ following: null, viewOwner: boxes === undefined ? "fit" : "person" });
          fitKept =
            boxes === undefined
              ? { view, upTo, box: () => unionBox(wholeDesign(get())), unmeasured: unmeasured() }
              : null;
          if (options?.glide === false) set({ view });
          else easeView(view, ZOOM_GLIDE_MS);
        }
      },
      fitSelection: (options) => {
        const state = get();
        const { selection } = state;
        // Elements not measured yet: the fit waits for their boxes (`setBoxes`).
        if (selection.kind === "nodes") {
          const boxes = state.boxes.get(selection.screen) ?? {};
          if (!selection.nodes.every((node) => boxes[node])) {
            fitWaiting = options ?? {};
            return;
          }
        }
        fitWaiting = null;
        if (selection.kind === "screens") {
          state.fit(
            selection.screens.flatMap((s) => screenBox(state, s) ?? []),
            { upTo: Math.min(4, options?.upTo ?? 4) },
          );
        } else if (selection.kind === "nodes") {
          const at = screenBox(state, selection.screen);
          const boxes = state.boxes.get(selection.screen) ?? {};
          const own = selection.nodes.flatMap((node) => {
            const box = boxes[node];
            return box && at ? [{ ...box, x: box.x + at.x, y: box.y + at.y }] : [];
          });
          state.fit(own, { upTo: options?.upTo ?? 8 });
        } else state.fit();
      },
      // Another tool taken, or another page of the column: something else begins (`textEnds`).
      setTool: (tool) =>
        set(
          tool !== get().tool && textEnds({ kind: "begin", what: "tool" })
            ? { tool, editingText: null }
            : { tool },
        ),
      holdTool: (heldTool) => set({ heldTool }),
      inTurn: (act) => {
        const run = () => {
          try {
            return act();
          } catch (error) {
            console.error("design: an act failed", error);
          }
        };
        if (turn === null) {
          const done = run();
          if (!(done instanceof Promise)) return;
          turn = done;
        } else turn = turn.then(run);
        const mine = turn.catch((error: unknown) => console.error("design: an act failed", error));
        turn = mine;
        void mine.then(() => {
          if (turn === mine) turn = null;
        });
      },
      select: (selection) => {
        // A new page an agent is writing is only its picture: nothing of it is there to choose.
        const drawn = (screen: string) => get().pictured.has(screen) && !confirmed.has(screen);
        if (
          (selection.kind === "nodes" && drawn(selection.screen)) ||
          (selection.kind === "screens" && selection.screens.some(drawn))
        )
          return;
        fitWaiting = null;
        set({ selection: thingsChosen(get().files, selection), editingText: null });
      },
      setHover: (hover) => {
        const was = get().hover;
        if (
          was === hover ||
          (was &&
            hover &&
            was.screen === hover.screen &&
            was.node === hover.node &&
            was.box?.x === hover.box?.x &&
            was.box?.y === hover.box?.y &&
            was.box?.width === hover.box?.width &&
            was.box?.height === hover.box?.height)
        ) {
          return;
        }
        set({ hover });
      },
      glideScreens: () => glide(),
      hearSteps: (steps, seat) => {
        const own = mark === null || !latest.order ? null : `${latest.order.seat}.${mark.mark}`;
        for (const step of steps) {
          // Somebody else's word: never one of this canvas's own, never a counter far past every
          // one seen (the person's own next steps are stamped past it).
          const fits = Number.isSafeInteger(step.clock) && step.clock > 0;
          if (step.seat === own || !fits || step.clock > clockSeen + HEARD_CLOCK_MOST) continue;
          // The newest of a stamp counts; one the Mate knows stays known (it never grows after).
          const was = heard.get(stampKey(step));
          heard.set(stampKey(step), {
            step,
            seat,
            known: was?.known ?? null,
            ...(was?.went === true ? { went: true as const } : {}),
          });
          // The person's next step is later than every step they saw.
          clockSeen = Math.max(clockSeen, step.clock);
        }
        if (seatsIn?.has(seat) !== true && !seatLeft.has(seat))
          seatLeft.set(seat, performance.now());
        letHeardGo();
        show(fold().files, { heardFrom: { seat }, drawnBy: "hand" });
      },
      seatsHere: (seats) => {
        seatsIn = seats;
        let moved = false;
        for (const { seat } of heard.values()) {
          if (seats.has(seat) === !seatLeft.has(seat)) continue;
          if (seats.has(seat)) seatLeft.delete(seat);
          else seatLeft.set(seat, performance.now());
          moved = true;
        }
        if (moved) letHeardGo();
      },
      tellSteps: (listener) => {
        stepEars.add(listener);
        return () => stepEars.delete(listener);
      },
      pull: (who, pull) => {
        if (pull === null) {
          if (!pulls.delete(who)) return;
        } else pulls.set(who, pull);
        // From the first pixel of the pull, not only once its place is in.
        const owner = pull === null ? {} : fitEnds();
        const pulled = new Map<string, PageHeld>();
        for (const { pages, held } of pulls.values())
          for (const page of pages) {
            const was = pulled.get(page);
            const height = held.height ?? was?.height;
            pulled.set(page, {
              x: (was?.x ?? 0) + held.x,
              y: (was?.y ?? 0) + held.y,
              ...(height === undefined ? {} : { height }),
            });
          }
        set({ ...owner, pulled });
      },
      setDrag: (drag) => {
        const was = get().drag;
        set({ drag });
        if (drag || was === null) return;
        // Let go: the heights held meanwhile, and the rows they push, settle now.
        const heights = new Map(get().heights);
        for (const [screen, height] of heldHeights) heights.set(screen, height);
        heldHeights.clear();
        relayout(heights);
      },
      setEditingText: (given, options) => {
        const id = ++givenId;
        const left = get().editingText;
        // Words drawn twice for effect are written in their first copy, the one a reader hears.
        const text = given === null ? undefined : get().files.get(given.screen)?.text;
        const tree = given === null ? null : get().tree(given.screen);
        const named =
          given === null || text === undefined || tree === null || given.node.includes("/")
            ? given
            : { ...given, node: twinsOf(text, tree, given.node).node };
        const element =
          named === null || tree === null
            ? undefined
            : idOfNode(get().files.get(named.screen)?.ids, tree, named.node.split("/")[0]!);
        const editing =
          named === null ? null : { ...named, ...(element === undefined ? {} : { element }) };
        const { undo } = get();
        const last = undo.at(-1);
        const joins = editing !== null && options?.joinsLast === true && last?.by === "You";
        set({
          editingText:
            editing === null ? null : { ...editing, id, ...(joins ? { made: true } : {}) },
          ...(joins ? { undo: [...undo.slice(0, -1), { ...last, typing: id }] } : {}),
        });
        // The page held under the field she leaves goes now, before what she wrote is offered.
        if (get().pageHeld !== null) show(fold().files);
        if (left !== null && left.screen !== editing?.screen) hugWords(left.screen);
      },
      // The offer says it all: what a line said of it a moment ago goes, and an older offer of the
      // same thing.
      offerBack: (offer) => {
        // What it tells was deleted stands again already, or the page holds what it brings back
        // (what took it was taken back before the offer came): it would go the moment it came.
        // Asked of the pages as they stand, not of one held under a field (`pageHeld`).
        const { files: shown, pageHeld } = get();
        const files = new Map(shown);
        if (pageHeld !== null) files.delete(pageHeld);
        if (standsAgain(offer, files) || !bringsBack(offer, files)) return;
        // One line per file: the newest holds all the person's recent work in it (`ownWork`).
        const others = get().offers.filter(({ change }) => change.file !== offer.change.file);
        offerMade.set(++givenId, madeOf(offer));
        set({ offers: [...others, { ...offer, id: givenId }], notice: null });
      },
      bringsBackNow: (change) => bringsBack({ change }, get().files),
      sameMakeNow: (file, made) => sameMake(makeOf(made), makeOf(get().files.get(file)?.made)),
      answerOffer: (id, back) => {
        const offer = get().offers.find((one) => one.id === id);
        if (offer === undefined) return;
        const offers = get().offers.filter((one) => one !== offer);
        set(offers.length === 0 ? { offers, brought: null } : { offers });
        // Pressed as what it names came back another way: it stands, nothing more to do.
        if (!back || standsAgain(offer, get().files)) return;
        const { file, theirs, mine, ops } = offer.change;
        const text = get().files.get(file)?.text ?? null;
        // Her things taken away by a page rewritten whole come back as the elements they were,
        // under their own ids, and what she had deleted that came back goes again by its id: one
        // step of hers, which a second press or another seat finds done already. One Undo takes
        // it back.
        if (ops !== undefined && text !== null) {
          const stamp = stampNow();
          const change = record(
            { by: "You", files: [{ file, before: text, after: mine }], steps: [stamp] },
            undefined,
          );
          queue([{ step: { ...stamp, file, ops }, change }]);
          return;
        }
        // A page taken away whose name another make holds now comes back whole beside it, under a
        // free name, the new page as it is: one step, so one Undo takes it away again.
        if (
          theirs === "" &&
          text !== null &&
          !sameMake(madeOf(offer), makeOf(get().files.get(file)?.made))
        ) {
          const back = freeName(file, new Set([...get().files.keys(), ...everNamed]));
          const width = get().places.get(file)?.width ?? 0;
          get().changeDesign({
            files: [
              {
                file: back,
                apply: (current) => (current === null ? mine : undefined),
                refused: "It changed again meanwhile. History still has yours.",
              },
              {
                file: MANIFEST_FILE,
                apply: (current) =>
                  writeManifest(current, besideIn(readManifest(current), file, back, width)),
                refused: "It changed again meanwhile. History still has yours.",
              },
            ],
          });
          // The person sees which page came back: the view brings it in where it is not.
          const box = screenBox(get(), back);
          if (box) see(box);
          return;
        }
        get().changeDesign({
          files: [
            {
              file,
              apply: (now) =>
                // A page taken away comes back whole while nothing stands in its place.
                now === null
                  ? theirs === ""
                    ? mine
                    : undefined
                  : joinFile(file, theirs, now, mine)?.text,
              refused: "It changed again meanwhile. History still has yours.",
            },
          ],
        });
      },
      setHeight: (screen, measured) => get().setHeights(new Map([[screen, measured]])),
      setHeights: (measured) => {
        const { heights, drag, painted } = get();
        let next: Map<string, number> | null = null;
        let nextPainted: Set<string> | null = null;
        for (const [screen, holds] of measured) {
          // A frame's own measure: it has drawn. A picture's tells the height alone.
          if (frames.has(screen) && !painted.has(screen))
            (nextPainted ??= new Set(painted)).add(screen);
          const height = get().standingHeight(screen, holds);
          const now = heights.get(screen);
          // While a hand drags, a screen may grow but does not shrink: resizing its frame each
          // step makes every step wait for the frame to draw again. It settles on release.
          if (drag && now !== undefined && height < now) {
            heldHeights.set(screen, height);
            continue;
          }
          heldHeights.delete(screen);
          if (now !== height) (next ??= new Map(heights)).set(screen, height);
        }
        if (nextPainted) set({ painted: nextPainted });
        if (!next) return;
        // While a hand drags nothing moves under it: the rows follow once it lets go.
        if (drag) set({ heights: next });
        else relayout(next);
      },
      standingHeight: (screen, measured) => {
        const file = get().files.get(screen);
        return file === undefined
          ? measured
          : standingHeight(treeOfFile(file).head, screen, measured);
      },
      previewHeight: (screen, height, held = true) => {
        const sizing = held ? { screen, height } : null;
        if (sizing?.height !== get().sizing?.height || sizing?.screen !== get().sizing?.screen)
          set({ sizing });
        if (get().heights.get(screen) !== height)
          relayout(new Map(get().heights).set(screen, height));
      },
      setBoxes: (screen, boxes) => {
        set({ boxes: new Map(get().boxes).set(screen, boxes) });
        if (fitWaiting) get().fitSelection(fitWaiting);
        hugWords(screen);
      },
      setLooks: (looks) => set({ looks }),
      setDrawn: (screen) => {
        const drawn = get().drawn;
        set({ drawn: new Map(drawn).set(screen, (drawn.get(screen) ?? 0) + 1) });
      },
      landing: (screen) => letGoOn.has(screen),
      drew: (screen, text) => {
        if (text === undefined) drawnText.delete(screen);
        else drawnText.set(screen, text);
        settleLetGo(screen);
      },
      landed: (screen) => {
        if (!letGoOn.has(screen)) return;
        const kept = letGoOn.get(screen)?.drag;
        letGoOn.delete(screen);
        const { previewing, drag } = get();
        // The drag let go, renamed or not (its last step is its own); a hand that took something
        // again meanwhile keeps its new one.
        const same = drag?.kind === "move" && kept?.kind === "move" && drag.by === kept.by;
        set({
          previewing: previewing.filter((one) => one !== screen),
          ...(same ? { drag: null } : {}),
        });
      },
      follow: (following) => {
        set(following === null ? { following } : { following, viewOwner: "person" });
        // A person is followed where the room says they point (`useFollowPerson`).
        if (following !== null && followedPerson(following) !== null) return;
        const hand = get().hands.find((h) => h.id === following);
        const box = hand ? screenBox(get(), hand.screen) : null;
        followedScreen = hand?.screen ?? null;
        if (box) glideView(viewToFit(box, 1));
      },
      // Whoever asks for a glide from outside does so for the person's press: the view is theirs.
      glideView: (to, ms, forKeys) => {
        if (get().viewOwner !== "person") set({ viewOwner: "person" });
        glideView(to, ms, forKeys);
      },
      see: (boxes) => {
        const union = unionBox(boxes);
        if (union) see(union);
      },
      seeChosen: () => {
        const state = get();
        const { insetBottom, insetLeft, insetRight, selection, view, viewport } = state;
        const at = selection.kind === "nodes" ? screenBox(state, selection.screen) : null;
        const inside = selection.kind === "nodes" ? state.boxes.get(selection.screen) : undefined;
        // A page not measured yet is seen as a whole.
        const union = unionBox(
          selection.kind === "screens"
            ? selection.screens.flatMap((screen) => screenBox(state, screen) ?? [])
            : selection.kind === "nodes" && at !== null
              ? selection.nodes.map((node) => {
                  const box = inside?.[node];
                  return box === undefined ? at : { ...box, x: at.x + box.x, y: at.y + box.y };
                })
              : [],
        );
        if (!union) return;
        const left = view.x + union.x * view.zoom;
        const top = view.y + union.y * view.zoom;
        const seen =
          left < viewport.width - insetRight &&
          left + union.width * view.zoom > insetLeft &&
          top < viewport.height - insetBottom &&
          top + union.height * view.zoom > CORNER_BAR_CLEAR;
        if (!seen) see(union);
      },
      setKeysHeld: (keysHeld) => {
        if (get().keysHeld !== keysHeld) set({ keysHeld });
      },
      setWriteNote: (writeNote) => set({ writeNote }),
      setNaming: (naming) => {
        if (get().naming !== naming) set({ naming });
      },
      setOpenNote: (openNote) => {
        if (get().openNote !== openNote) set({ openNote });
      },
      holdView: () => {
        stopGlide();
        if (get().viewOwner !== "person") set({ viewOwner: "person" });
        fitKept = null;
      },
      askEdit: () => set((state) => ({ editAsked: state.editAsked + 1 })),
      askLibrary: (libraryAsked) => set({ libraryAsked }),
      setScreenTheme: (screenTheme) => set({ screenTheme }),
      setGroundScheme: (groundScheme) => {
        if (get().groundScheme !== groundScheme) set({ groundScheme });
      },
      setScreenAxis: (axis, value) =>
        set((state) => ({ screenAxes: { ...state.screenAxes, [axis]: value } })),
      chooseCardVariant: (file, value) =>
        set((state) => {
          const { [file]: _gone, ...rest } = state.cardVariants;
          return { cardVariants: value === null ? rest : { ...rest, [file]: value } };
        }),
      setLayersOpen: (layersOpen) =>
        set(layersOpen ? { layersOpen, cardFront: "left" } : { layersOpen }),
      setCardFront: (cardFront) => {
        if (get().cardFront !== cardFront) set({ cardFront });
      },
      setColumnPage: (columnPage) =>
        set({
          columnPage,
          layersOpen: true,
          cardFront: "left",
          ...(textEnds({ kind: "begin", what: "column" }) ? { editingText: null } : {}),
        }),
      openPart: (file) => {
        const state = get();
        if (!state.files.has(file)) return;
        // Wherever it was gone to from (an instance, a page, a press in the conversation), its
        // closing comes back to that: what was selected and the very view.
        if (!state.cameFrom.has(file)) {
          const { selection } = state;
          set({
            cameFrom: new Map(state.cameFrom).set(file, {
              selection,
              files: state.files,
              view: state.view,
              viewOwner: state.viewOwner,
              width:
                selection.kind === "nodes" && selection.screen !== file
                  ? (state.boxes.get(selection.screen)?.[selection.nodes[0] ?? ""]?.width ?? null)
                  : null,
            }),
          });
        }
        if (!state.openParts.includes(file)) {
          show(state.files, { openParts: [...state.openParts, file] });
        }
        get().select({ kind: "screens", screens: [file] });
        // Whole, at a size that fits and never past 100 %, as a page opens; fitted again as the
        // card measures how tall it stands.
        get().fitSelection({ upTo: 1 });
        set({ viewOwner: "fit" });
        fitKept = {
          view: glidingTo ?? get().view,
          upTo: 1,
          box: () => screenBox(get(), file),
          unmeasured: unmeasured(),
        };
      },
      setPage: (page) => {
        show(get().files, { page, selection: NOTHING_SELECTED });
        // Another page's pages stand elsewhere: nothing to glide from.
        get().fit(undefined, { glide: false });
      },
      moveToPage: (screens, page) => {
        if (!get().mayEdit) return;
        // A new page is gone to, as it is made; screens sent to one that stands leave the person
        // where they are.
        const made = !get().manifest.pages.some((each) => each.name === page);
        get().changeManifest((manifest) => {
          // The first page is every screen until there are two: it gets a name of its own.
          const pages = canvasesNamed(
            manifest.pages,
            get().screens.filter(
              (file) => designFileKind(file) === "screen" && !screens.includes(file),
            ),
          );
          const moved = pages.map((each) => ({
            ...each,
            screens: each.screens.filter((file) => !screens.includes(file)),
          }));
          const target = moved.find((each) => each.name === page);
          return {
            ...manifest,
            pages: target
              ? moved.map((each) =>
                  each.name === page ? { ...each, screens: [...each.screens, ...screens] } : each,
                )
              : [...moved, { name: page, screens: [...screens] }],
          };
        });
        if (made) get().setPage(page);
      },
      closePart: (file) => {
        const state = get();
        if (!state.openParts.includes(file)) return;
        const from = state.cameFrom.get(file);
        const cameFrom = new Map(state.cameFrom);
        cameFrom.delete(file);
        const own = (selection: CanvasSelection) =>
          selection.kind === "screens"
            ? selection.screens.includes(file)
            : selection.kind === "nodes" && selection.screen === file;
        // What was selected then, unless it was the card itself; the card's own selection goes
        // with it: nothing speaks of a card that is gone.
        const selection =
          from !== undefined && !own(from.selection)
            ? followChoice(from.selection, from.files, state.files)
            : own(state.selection)
              ? NOTHING_SELECTED
              : state.selection;
        show(state.files, {
          openParts: state.openParts.filter((open) => open !== file),
          selection,
        });
        set({ cameFrom });
        if (from === undefined) return;
        stopGlide();
        set({ view: from.view, viewOwner: from.viewOwner });
      },
      setInsetRight: (insetRight) => set({ insetRight }),
      setInsetLeft: (insetLeft) => set({ insetLeft }),
      setInsetBottom: (insetBottom) => set({ insetBottom }),
      setToolsWidth: (toolsWidth) => set({ toolsWidth }),
      setPerson: (person, personId = null) => set({ person, personId }),
      setMenu: (menu) => set({ menu }),
      openView: () => {
        const state = get();
        // A page or a look asked for wins over where the person left the design.
        if (state.openAt !== null || state.openLook !== null) lookHeld = null;
        if (lookHeld !== null && aimHeld(state)) {
          opened = true;
          return;
        }
        const looked = state.openLook === null ? null : lookOpens(state, state.openLook);
        const asked = state.openAt === null ? null : screenBox(state, state.openAt);
        const view = looked
          ? looked
          : asked
            ? viewToFit(asked, 1)
            : nothingDrawn(state)
              ? firstView(state)
              : openingView(state, true);
        stopGlide();
        // At the screen asked for the view is the person's own; the whole design's follows it.
        // With nothing to open on yet, the view follows: the first pages open it.
        opened = view !== null;
        if (view) set({ view, viewOwner: asked === null && looked === null ? "canvas" : "person" });
        else set({ viewOwner: "canvas" });
      },
      showCanvas: (shown) => {
        if (get().shown !== shown) set(shown ? { shown, openAt: null, openLook: null } : { shown });
        if (!shown) return;
        settle();
        // A held look judged while the canvas stood unseen is taken now: the view is the person's.
        if (lookHeld !== null && roomKnown && get().heights.has(lookHeld.s)) lookHeld = null;
      },
      showLook: (look) => {
        const state = get();
        if (!state.shown) {
          set({ openLook: look });
          return;
        }
        const view = lookView(state, look);
        if (!view) return;
        set({ viewOwner: "person", following: null });
        glideView(view);
      },
      showScreen: (screen) => {
        const state = get();
        const box = screenBox(state, screen);
        if (!state.shown) {
          set({ openAt: screen });
          if (box) {
            stopGlide();
            set({ view: viewToFit(box, 1), viewOwner: "person", following: null });
          }
          return;
        }
        if (!box) return;
        set({ viewOwner: "person", following: null });
        glideView(viewToFit(box, 1));
      },
      whereShown: (screen) => {
        const box = screenBox(get(), screen);
        if (!box) return null;
        const { x, y, zoom } = viewToFit(box, 1);
        return {
          x: x + box.x * zoom,
          y: y + box.y * zoom,
          width: box.width * zoom,
          height: box.height * zoom,
        };
      },
      refit: (newRoom = false) => {
        const state = get();
        // Never under a hand at work: the view follows once the words or the drag are let go.
        // Before the canvas is shown its opening aims it (`openView`).
        if (!state.shown || state.drag !== null || state.editingText !== null) return;
        // Every Mate's hands are here, another's too (`matesHands`): one's end waits for the rest.
        const drawing = state.hands.length > 0 && turnScreens.length > 0;
        const cause = viewCause({ opened, settled, newRoom, drawing, made: turnMade !== null });
        if (cause === null) {
          settle();
          return;
        }
        const made = turnMade ?? [];
        if (cause === "turnEnd") turnMade = null;
        const now = state.view;
        const aims = (
          cause === "firstPages"
            ? [firstView(state)]
            : cause === "room"
              ? [openingView(state)]
              : cause === "drawing"
                ? drawingViews(state)
                : [madeView(state, made)]
        ).flatMap((aim) => aim ?? []);
        if (cause === "firstPages" && aims.length === 0) return;
        const view = viewMove({ owner: state.viewOwner, cause, aims, now });
        opened = true;
        settle();
        if (!view) return;
        // The first page comes where the blank page stood: aimed at once, never flown to.
        if (cause === "firstPages") {
          stopGlide();
          set({ view });
        } else glideView(view, drawing ? WATCH_GLIDE_MS : REFIT_GLIDE_MS);
      },
      // A picture or a font is stored by the Mate: it waits for it, said at the press. A picture
      // goes as its same pixels in fewer bytes, by whichever way it came (`lighterPicture`).
      putAsset: async (file) => {
        if (get().sourceState !== "live") throw awayWithFile();
        const name = await latest.putAsset(await lighterPicture(file));
        if (!get().assets.has(name)) set({ assetsComing: new Set(get().assetsComing).add(name) });
        return name;
      },
      putPhotoFile: async (file, bytes) => {
        if (get().sourceState !== "live") throw awayWithFile();
        if (!latest.putPhotoFile) throw new Error("This design keeps no photos.");
        await latest.putPhotoFile(file, bytes);
        if (!get().assets.has(file)) set({ assetsComing: new Set(get().assetsComing).add(file) });
      },
      putFont: async (file) => {
        if (get().sourceState !== "live") throw awayWithFile();
        return latest.putFont ? latest.putFont(file) : { file: await latest.putAsset(file) };
      },
      findFonts: async (query) => (latest.findFonts ? latest.findFonts(query) : []),
      takeFont: async (id) => {
        if (get().sourceState !== "live") throw awayWithFile();
        if (!latest.takeFont) throw new Error("Open fonts cannot be reached from here.");
        return latest.takeFont(id);
      },
      vectorise: (file, look) =>
        get().sourceState !== "live"
          ? Promise.reject(new Error("Tracing waits until the Mate is back."))
          : (latest.vectorise?.(file, look) ??
            Promise.reject(new Error("Pictures cannot be traced here."))),
      madeDone: (id, how) => void latest.madeDone?.(id, how),
      copyFrom: (from, files) =>
        latest.copyFrom?.(from, files) ??
        Promise.reject(new Error("This design cannot copy from another here.")),
      assetUrl: (file) => latest.assets.get(file.replace(/^\.\//u, ""))?.url ?? null,
      bringPage: (page) =>
        latest.bringPage?.(page) ??
        Promise.reject(new Error("This Mate has no browser to read a page with.")),
      pictureBoxes: (file) =>
        latest.pictureBoxes?.(file) ?? Promise.resolve({ kind: "unread" } as const),
      takePicture: (page) =>
        latest.takePicture?.(page) ??
        Promise.reject(new Error("This Mate has no browser to take a picture with.")),
      appFiles: (query) => latest.appFiles?.(query) ?? Promise.resolve([]),
      appFile: (path) => latest.appFile?.(path) ?? Promise.resolve(null),
      appMatches: (pattern) => latest.appMatches?.(pattern) ?? Promise.resolve([]),
      removeFiles: (gone) => {
        const state = get();
        if (!state.mayEdit || gone.length === 0) return;
        get().changeDesign({
          files: gone.map((file) => ({
            file,
            apply: () => null,
            refused: `${file} was changed meanwhile, so it was not deleted.`,
          })),
        });
        set({ selection: NOTHING_SELECTED });
      },

      pressed: (screen, values) => {
        if (values.size === 0) return;
        // Shown on the page at once, the same values the room is told and the page will hold.
        frames.get(screen)?.post({ kind: "pressed", looks: Object.fromEntries(values) });
        clearTimeout(handEnds);
        set({
          handLook: {
            screen,
            nodes: [...values.keys()],
            values: [...values.values()],
            at: performance.now(),
            eased: false,
            ended: null,
          },
        });
        handEnds = setTimeout(() => endHand("kept"), PRESSES_RUN_MS);
      },
      edit: (screen, given, run, theme) => {
        editsMade += 1;
        // An element inside an instance changes in that instance's x-set (`instanceSets.ts`).
        const edits: ReadonlyArray<ScreenEdit> = Array.isArray(given)
          ? given
          : [given as ScreenEdit];
        const inner = innerEdits(store, screen, edits);
        if (inner === null) {
          get().say(
            "Inside an instance its words, look, picture and Hide change; the rest is the component's.",
          );
          return null;
        }
        // A loose thing stays one: its page moves, sizes and copies with it, in the same step.
        const loose = looseFollow(get(), screen, inner.edits, screenBox(get(), screen));
        const applied = get().changeDesign({
          screen: { file: screen, edits: [...inner.edits, ...(loose?.edits ?? [])] },
          files: [...inner.files, ...alsoChanges(get(), screen, edits), ...(loose?.files ?? [])],
          ...(run === undefined ? {} : { run }),
          ...(theme === undefined ? {} : { theme }),
        });
        if (applied && loose?.chosen) get().select(loose.chosen);
        // An element inside an instance stays selected: its set is no element of the screen's.
        const named = edits.flatMap((each) =>
          "nodes" in each ? each.nodes.filter((node) => node.includes("/")) : [],
        );
        if (applied && named.length > 0) get().select({ kind: "nodes", screen, nodes: named });
        return applied;
      },
      changeDesign: ({ screen, files = [], typing, run, theme: written, history }) => {
        const state = get();
        if (!state.mayEdit) return null;
        /** A person's press the page cannot take: nothing changes, and it is said, never dropped. */
        const refused = () => {
          say(NOT_TAKEN);
          return null;
        };
        const entries: Array<DesignChange["files"][number]> = [];
        const made: Array<OpStep> = [];
        let applied: AppliedEdit | null = null;
        /** What the inspector reads a property's value as, where the file itself sets one. */
        const valueOf = (node: NodeId, prop: string) =>
          state.looks.find((look) => look.node === node)?.declared[prop] ?? null;
        if (screen !== undefined) {
          const current = state.files.get(screen.file);
          if (!current) return null;
          let text = current.text;
          let selection: ReadonlyArray<NodeId> = [];
          // The design's own names (`rounded-card`) read as Tailwind's: by the theme it stands on,
          // or the one its act began on.
          const theme =
            written !== undefined ? written : (state.files.get(THEME_FILE)?.text ?? null);
          // Words typed into a component's card where a use may set them are what a use shows.
          const own =
            designFileKind(screen.file) === "part" ? cardEdits(text, screen.edits) : screen.edits;
          // Words drawn twice for effect are one text: the copies take the words written.
          const given = withTwinWords(text, state.tree(screen.file), own);
          /** Each edit with the text it was made on. */
          const done: Array<{ edit: ScreenEdit; on: string }> = [];
          for (const edit of given) {
            const read = sourceOf(text);
            const next = applyEdit(text, edit, theme, read);
            if (!next) return refused();
            done.push({ edit, on: text });
            // The new text's reading, never made twice: the one the edit made to find what it
            // chose, or, for a look changed, the page's carried over (a held arrow).
            if (!trees.has(next.text)) {
              // Read plainly, a text that came to use a component names what it draws otherwise.
              const own =
                next.source?.words.reading.partHeading !== undefined || !/<x-/iu.test(next.text)
                  ? next.source
                  : undefined;
              const carried = own ?? carriedSource(read, text, next.text);
              if (carried !== null) keepSource(next.text, carried);
            }
            text = next.text;
            selection = next.selection;
          }
          // A joined shape whose parts this changed draws what they make now, in the same step.
          const joins = text.includes("data-join")
            ? (joinedPathNow()?.rejoinEdits(text) ?? [])
            : [];
          for (const edit of joins) {
            const next = applyEdit(text, edit, theme);
            if (!next) continue;
            done.push({ edit, on: text });
            text = next.text;
          }
          applied = { text, selection };
          if (text !== current.text) {
            entries.push({ file: screen.file, before: current.text, after: text });
            // Each edit a step of its own, said as ops on the ids of the page it was made on.
            let page = idText(current);
            let apart: IdsApart | null = null;
            /** An edit that changed the page and whose ops say nothing of it: a defect. */
            let unsaid: ScreenEdit | null = null;
            /** What the last of the person's edits chose, by the ids its ops gave it. */
            let chosenIds: ReadonlyArray<string> | null = null;
            for (const [at, { edit, on }] of done.entries()) {
              const stamp = stampNow();
              const after = done[at + 1]?.on ?? text;
              const ops = editOps(
                page,
                edit,
                stamp,
                valueOf,
                treeOf(page.text),
                theme,
                sourceOf(page.text),
                // What the edit made of the page, read once: where its ops start from that page.
                page.text === on ? { text: after, tree: treeOf(after) } : undefined,
              );
              if ("apart" in ops) {
                apart = ops;
                break;
              }
              if (ops.length === 0) {
                // Bytes written otherwise that read the same (classes in another order) say nothing.
                if (meaningOf(after) === meaningOf(on)) continue;
                unsaid = edit;
                break;
              }
              const step = { ...stamp, file: screen.file, ops };
              made.push(step);
              if (at === given.length - 1) chosenIds = idsChosenBy(edit, ops);
              // Laid by its own stamp, as every Mate and the page shown lay it: two things put in
              // after the same element stand in the order of their steps (a text put right before
              // another person's new one), and a step without its stamp would stand after it.
              page = setsValuesOnly(ops)
                ? { text: after, ids: page.ids }
                : pageNow(screen.file, page, [step]);
            }
            // A page changed by an edit that no step says would stand here and never reach any Mate:
            // it must not happen. The press is refused, said to the person, and logged as a defect.
            if (unsaid !== null) {
              console.error("design: an edit changed the page but its ops say nothing; refused", {
                file: screen.file,
                edit: unsaid.kind,
              });
              return refused();
            }
            // A page whose ids do not line up with its elements names elements by place wrongly: the
            // press is refused rather than stand here and go at the Mate's word, and said. It should
            // never happen; the log says it did.
            if (apart !== null) {
              const { elements, ids } = apart;
              console.warn("design: an edit on a page whose ids are apart did nothing", {
                file: screen.file,
                elements,
                ids,
              });
              return refused();
            }
            // Where its ops lay the page otherwise than the edit's own text, the page stands as the
            // ops give it, text and ids together: ids are named by place, and ids of another order
            // named the next press's element wrongly (a card drawn after a group nudged the
            // heading). What the edit chose is followed onto it.
            if (page.text !== text && made.some((step) => step.file === screen.file)) {
              const followed = followNodes(treeOf(text), treeOf(page.text), selection);
              selection = selection.flatMap((node) => {
                const next = followed.get(node);
                return next === undefined ? [] : [next];
              });
              text = page.text;
              applied = { text, selection };
              entries[entries.length - 1] = {
                file: screen.file,
                before: current.text,
                after: text,
              };
            }
            // What the edit chose, by the ids its ops gave it: handed on by them, and chosen on the
            // page by them, never by a place or a likeness (a copy reads as its original does).
            if (page.text === text) {
              const order = elementOrder(treeOf(text));
              const byOps =
                chosenIds !== null && chosenIds.length === selection.length ? chosenIds : null;
              const places = new Map([...page.ids].map(([at, id]) => [id, at] as const));
              const nodes = (byOps ?? []).map((id) => order[places.get(id) ?? -1]);
              if (byOps !== null && nodes.every((node): node is NodeId => node !== undefined)) {
                selection = nodes;
                applied = { text, selection, ids: byOps };
              } else {
                const ids = selection.map((node) => page.ids.get(order.indexOf(node)));
                if (ids.every((id): id is string => id !== undefined))
                  applied = { text, selection, ids };
              }
            }
          }
        }
        for (const change of files) {
          const now = state.files.get(change.file);
          const before = now?.text ?? null;
          const after = change.apply(before);
          if (after === undefined) {
            say(change.refused);
            return null;
          }
          if (after === before) continue;
          entries.push({ file: change.file, before, after });
          const stamp = stampNow();
          const ops = fileOps(change.file, now === undefined ? null : idText(now), after, stamp);
          // Ops that do not give what was written would stand here and never reach any Mate as
          // written: it must not happen. The press is refused, seen as nothing, and said as a defect.
          if (ops.unsaid !== undefined) {
            console.error("design: a page written whole that its ops do not say; refused", {
              file: change.file,
              unsaid: ops.unsaid,
            });
            return refused();
          }
          if (ops.length > 0) made.push({ ...stamp, file: change.file, ops });
        }
        if (entries.length === 0 || made.length === 0) {
          return applied;
        }
        const runs = run ?? lookRun(screen, files);
        const joining = runs ?? (typing === undefined ? undefined : `typing:${String(typing)}`);
        const act = {
          by: "You",
          files: entries,
          ...(typing === undefined ? {} : { typing }),
          ...(runs === undefined ? {} : { run: runs }),
        };
        const goesOn = history === false ? undefined : goesOnWith(act, run !== undefined);
        // The next edit of a run joins its step while that is not sent: one step, one value. Only
        // within one act: a step in two of them would be taken back whole with either.
        const only = made.length === 1 ? made[0]! : undefined;
        const joined =
          joining === undefined || only === undefined
            ? null
            : joinedStep(
                pending.at(-1),
                {
                  step: only,
                  run: joining,
                  on: confirmed.get(only.file),
                  act: history === false ? "none" : (goesOn?.id ?? "new"),
                },
                everSent,
              );
        const steps: ReadonlyArray<OpStep> = joined === null ? made : [joined];
        const id =
          history === false
            ? undefined
            : record({ ...act, steps: steps.map(({ seat, clock }) => ({ seat, clock })) }, goesOn);
        if (joined !== null) pending = pending.slice(0, -1);
        // A screen set as a whole (its name, size, theme) stays selected as a screen.
        const setsScreen =
          state.selection.kind === "screens" &&
          (applied?.selection ?? []).every((node) => node === treeOf(applied!.text).body);
        // A look, a value or words changed leaves the choice as it was: four things moved, spread
        // or resized stay four. What adds, takes away or moves elements chooses what it made.
        const keepsChoice =
          state.selection.kind === "nodes" &&
          state.selection.screen === screen?.file &&
          screen.edits.every((edit) => KEEPS_CHOICE.has(edit.kind));
        // What the canvas derives by itself (a joined shape's outline) chooses nothing: nobody did it.
        queue(
          steps.map((step) => ({
            step,
            ...(id === undefined ? {} : { change: id }),
            ...(joining === undefined ? {} : { run: joining, on: confirmed.get(step.file) }),
          })),
          screen === undefined || applied === null || setsScreen || keepsChoice || history === false
            ? {}
            : // On the page as it stands with this step laid, which may hold another person's step
              // laid before it: what it chose by its ids there, never by its place.
              (shown) => {
                const nodes = chosenIn(shown.get(screen.file), applied!);
                return {
                  selection:
                    nodes.length > 0
                      ? { kind: "nodes", screen: screen.file, nodes }
                      : NOTHING_SELECTED,
                };
              },
        );
        return applied;
      },
      previewToken: (name, theme, value) => {
        const state = get();
        if (value === null) {
          for (const screen of tokenShown) showOn(screen, null);
          tokenShown = new Set();
          tokenNow = null;
          if (state.previewing.length > 0) set({ previewing: [] });
          // The change it is let go into is written in the same moment, before or just after.
          const tone = state.handTone;
          if (tone !== null && tone.ended === null)
            queueMicrotask(() => {
              if (get().handTone !== tone) return;
              const kept = get().files.get(THEME_FILE)?.text !== themeAtTone;
              set({ handTone: { ...tone, ended: kept ? "kept" : "dropped" } });
            });
          return;
        }
        if (state.handTone === null || state.handTone.ended !== null)
          themeAtTone = state.files.get(THEME_FILE)?.text;
        set({ handTone: { name, theme, value, ended: null } });
        if (tokenPages?.name !== name || tokenPages.files !== state.files)
          tokenPages = { name, files: state.files, pages: pagesUsing(name, state.files) };
        tokenNow = { name, theme, value };
        const inSight: Array<{ screen: string; area: number }> = [];
        for (const screen of tokenPages.pages) {
          const body = tokenBody(screen);
          if (body === null) continue;
          const box = screenBox(state, screen);
          if (box === null || speck(box, state.view.zoom)) continue;
          // How much of it the stage shows: the most seen first.
          const { view, viewport } = state;
          const left = Math.max(0, view.x + box.x * view.zoom);
          const top = Math.max(0, view.y + box.y * view.zoom);
          const right = Math.min(viewport.width, view.x + (box.x + box.width) * view.zoom);
          const bottom = Math.min(viewport.height, view.y + (box.y + box.height) * view.zoom);
          if (right > left && bottom > top)
            inSight.push({ screen, area: (right - left) * (bottom - top) });
          tokenShown.add(screen);
          showOn(screen, { kind: "style", nodes: [body], set: { [name]: value } });
        }
        // A page in sight large enough to tell a colour on, shown as its picture, goes live while
        // the value is dragged, the largest first, so many: a picture cannot follow it, and a frame
        // for every speck of a design seen whole would cost the drag its pace. The rest take the
        // value once it is let go.
        const wanted = inSight
          .toSorted((a, b) => b.area - a.area)
          .slice(0, PREVIEW_LIVE_MOST)
          .map(({ screen }) => screen);
        // A few more with each move, never all at once: each new frame costs the move it comes in.
        const { previewing } = state;
        const kept = previewing.filter((screen) => wanted.includes(screen));
        const seen = [
          ...kept,
          ...wanted.filter((screen) => !kept.includes(screen)).slice(0, PREVIEW_LIVE_EACH),
        ];
        if (seen.length !== previewing.length || seen.some((one, at) => previewing[at] !== one))
          set({ previewing: seen });
      },
      hearTone: (who, tone) => {
        const was = heardTones.get(who);
        const end = () => {
          const held = heardTones.get(who);
          if (held === undefined) return;
          clearTimeout(held.timer);
          for (const release of held.awake.values()) release();
          heardTones.delete(who);
          showToned();
        };
        if (tone === null) {
          for (const screen of was?.pages ?? []) toneOn(who, screen, null);
          end();
          return;
        }
        const state = get();
        const pages = new Set(
          pagesUsing(tone.name, state.files).filter(
            (screen) => tokenBody(screen, tone.theme) !== null,
          ),
        );
        for (const screen of was?.pages ?? []) if (!pages.has(screen)) toneOn(who, screen, null);
        for (const screen of pages) toneOn(who, screen, tone);
        const held = was ?? { tone, pages, awake: new Map(), timer: undefined };
        held.tone = tone;
        held.pages = pages;
        heardTones.set(who, held);
        // The largest pages in sight come live while it goes, as for one's own drag: a picture
        // cannot follow it.
        const inSight = [...pages].flatMap((screen) => {
          const box = screenBox(state, screen);
          return box === null || speck(box, state.view.zoom) || !screenInView(state, screen)
            ? []
            : [{ screen, area: box.width * box.height }];
        });
        const wanted = new Set(
          inSight
            .toSorted((a, b) => b.area - a.area)
            .slice(0, PREVIEW_LIVE_MOST)
            .map(({ screen }) => screen),
        );
        for (const [screen, release] of held.awake)
          if (!wanted.has(screen)) {
            release();
            held.awake.delete(screen);
          }
        // A few more with each value heard, never all at once, as for one's own drag: each new
        // frame costs the move it comes in.
        for (const screen of [...wanted]
          .filter((one) => !held.awake.has(one))
          .slice(0, PREVIEW_LIVE_EACH))
          held.awake.set(screen, get().keepAwake(screen));
        showToned();
        // Let go into a change: its frames keep it until they draw that change; then it goes.
        clearTimeout(held.timer);
        held.timer = tone.kept ? setTimeout(end, TONE_LANDS_MS) : undefined;
      },
      preview: (screen, edit, keep) => {
        const letGo = keep === true && edit === null;
        showOn(screen, edit, letGo);
        handShows(screen, edit);
        if (letGo) {
          letGoOn.set(screen, { drag: get().drag, stamped });
          settleLetGo(screen);
          return;
        }
        letGoOn.delete(screen);
        // A page shown as its picture comes live while a value of its element is dragged, as the
        // pages of a dragged variable do (`previewToken`): a picture cannot follow it.
        const state = get();
        const box = screenBox(state, screen);
        const live = edit === null || box === null || speck(box, state.view.zoom) ? [] : [screen];
        if (
          live.length !== state.previewing.length ||
          live.some((one) => one !== state.previewing[0])
        )
          set({ previewing: live });
      },
      placeScreens: (moves, options) => {
        const state = get();
        const flow = options?.flow ?? [];
        const unplace = [...(options?.unplace ?? []), ...flow];
        if (!state.mayEdit || (moves.size === 0 && unplace.length === 0)) return;
        if (options?.glide) glide();
        const at = Date.now();
        // Placed by hand, the rest stands where it stands; a tidy lays them all anew.
        const still = flow.length === 0 && unplace.length === 0;
        get().changeManifest(
          (manifest) => {
            const after = placed(manifest);
            return still ? get().standStill(manifest, after) : after;
          },
          options?.run === undefined ? undefined : { run: options.run },
        );
        function placed(manifest: DesignManifest): DesignManifest {
          return {
            ...manifest,
            places: Object.fromEntries(
              Object.entries({ ...manifest.places, ...Object.fromEntries(moves) }).filter(
                ([file]) => !unplace.includes(file),
              ),
            ),
            // A screen given a place leaves its row; a screen laid anew takes its new row.
            rows: {
              ...Object.fromEntries(
                Object.entries(manifest.rows).filter(
                  ([file]) => !moves.has(file) && !flow.includes(file),
                ),
              ),
              ...Object.fromEntries(
                flow.map((file, n) => [
                  file,
                  options?.wrap === undefined ? { at, n } : { at, n, wrap: options.wrap },
                ]),
              ),
            },
            // A tidy of the whole design: the app's pages with no screen flow after the rest.
            live:
              flow.length > 0
                ? manifest.live.map((page) => (page.placed ? { ...page, placed: false } : page))
                : manifest.live,
          };
        }
      },
      standStill: (before, after, made = new Map()) => {
        const { files, screens, heights } = get();
        const laid = (also: ReadonlyMap<string, string>) =>
          [...screens, ...[...also.keys()].filter((file) => !screens.includes(file))].flatMap(
            (file) => {
              const made = also.get(file);
              const held = files.get(file);
              if (made !== undefined) return [{ file, head: treeOf(made).head }];
              return held === undefined ? [] : [{ file, head: treeOfFile(held).head }];
            },
          );
        return keepStanding(
          { screens: laid(new Map()), manifest: before, heights },
          { screens: laid(made), manifest: after, heights },
        );
      },
      changeManifest: (change, options) => {
        get().changeDesign({
          files: [
            {
              file: MANIFEST_FILE,
              refused: "The design's places could not be saved.",
              apply: (text) => writeManifest(text, change(readManifest(text))),
            },
          ],
          ...(options?.history === false ? { history: false } : {}),
          ...(options?.run === undefined ? {} : { run: options.run }),
        });
      },
      newScreenFile: (title, taken) => {
        const order = latest.order;
        // Four letters of a hash (FNV-1a) of this canvas's seat and of this page's own load: apart
        // for every seat, and for a reload that takes the same mark again.
        let hash = 0x811c9dc5;
        for (const char of `${order?.seat ?? ""}.${markNow()}.${loaded}`)
          hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
        const tail =
          order === undefined || order === null ? "" : hash.toString(36).padStart(4, "0").slice(-4);
        const file = freeScreenFile(
          title,
          tail,
          (candidate) =>
            everNamed.has(candidate) ||
            get().files.has(candidate) ||
            taken?.has(candidate) === true,
        );
        everNamed.add(file);
        return file;
      },
      createFile: (file, text) => {
        if (!get().mayEdit) return;
        get().changeDesign({
          files: [
            {
              file,
              refused: madeMeanwhileLine(get().files, file, text),
              apply: (current) => (current === null ? text : undefined),
            },
          ],
        });
      },
      undoChange: () =>
        takeBack("undo", (stack) =>
          stack.findLastIndex((change) => change.by === "You" && change.steps !== undefined),
        ),
      redoChange: () => takeBack("redo", (stack) => stack.length - 1),
      filesAt: (id) => {
        const { undo, redo, files } = get();
        const texts = new Map<string, string | null>([...files].map(([file, t]) => [file, t.text]));
        const ahead = redo.findIndex((change) => change.id === id);
        const at = id === null ? -1 : undo.findIndex((change) => change.id === id);
        if (ahead === -1 && id !== null && at === -1) return null;
        if (ahead === -1) {
          // Every change is a step of the list, anybody's: each file stood then as the first
          // step after that moment found it.
          for (const { files: changed } of undo.slice(at + 1).toReversed())
            for (const { file, before } of changed) texts.set(file, before);
        } else {
          // Ahead: each undo taken back, the files as they stood before it was made.
          for (const { files: changed } of redo.slice(ahead).toReversed())
            for (const { file, before } of changed) texts.set(file, before);
        }
        return new Map(
          [...texts].flatMap(([file, text]) =>
            text === null
              ? []
              : [
                  [
                    file,
                    files.get(file)?.text === text
                      ? files.get(file)!
                      : { file, revision: `then:${String(id)}:${file}`, text },
                  ] as const,
                ],
          ),
        );
      },
      takeBackChange: (id) => takeBack("undo", (stack) => stack.findIndex((c) => c.id === id)),
      say,
      sayWhile,
      dismissNotice: () => set({ notice: null, told: noticeGone(get().told) }),
      heardOnce: (heard) => {
        const said = sayOnce(get().told, heard);
        const pressed = said.kind === "press" || (said.kind !== "nothing" && heard.press);
        set({ told: toldLinesAfter(get().told, heard, said, pressed) });
        return said;
      },
      dismissBrought: () => set({ brought: null }),
      screenName: (screen) => {
        const kind = designFileKind(screen);
        if (kind === "screen") return screenNameIn(get().files, screen);
        // A component is called by its title, else by its file in words: never `parts/x.html`.
        return get().tree(screen)?.head.title || (kind === "part" ? fileWords(screen) : screen);
      },
      ownStepIn: (screen, node) => {
        const shown = get().files.get(screen);
        const tree = shown === undefined ? null : treeOf(shown.text);
        if (shown?.ids === undefined || tree === null) return false;
        const order = elementOrder(tree);
        const piece = new Set<Id>();
        const add = (one: NodeId) => {
          const id = shown.ids![order.indexOf(one)];
          if (id !== undefined) piece.add(id);
          for (const child of tree.nodes.get(one)?.children ?? []) add(child);
        };
        add(node);
        return [...kept.values(), ...pending.map(({ step }) => step)].some(
          (step) =>
            step.file === screen &&
            step.ops.some(
              (op) =>
                ("id" in op && typeof op.id === "string" && piece.has(op.id)) ||
                ("parent" in op && piece.has(op.parent)) ||
                ("ids" in op && op.ids.some((id) => piece.has(id))),
            ),
        );
      },
      tree: (screen) => {
        const file = get().files.get(screen);
        if (!file) return null;
        const tree = treeOfFile(file);
        return designFileKind(screen) === "part" ? cardOf(screen, tree) : tree;
      },
      registerFrame: (screen, port) => {
        if (port) {
          frames.set(screen, port);
          // A new frame has drawn nothing yet: it says the page it loaded once it is up.
          drawnText.delete(screen);
          const body = tokenNow === null ? null : tokenBody(screen);
          if (tokenNow !== null && body !== null && tokenPages?.pages.includes(screen) === true) {
            tokenShown.add(screen);
            port.post({
              kind: "preview",
              nodes: [body],
              set: { [tokenNow.name]: tokenNow.value },
            });
          }
          for (const [who, { tone, pages }] of heardTones)
            if (pages.has(screen)) toneOn(who, screen, tone);
          return;
        }
        frames.delete(screen);
        // Its frame gone, a drag let go there waits for no page of it.
        drawnText.delete(screen);
        settleLetGo(screen);
        const painted = new Set(get().painted);
        if (painted.delete(screen)) set({ painted });
        get().setStanding(screen, false);
      },
      frame: (screen) => frames.get(screen) ?? null,
      setLive: (live) => {
        const { live: was, framed, screens } = get();
        if (was.length === live.length && was.every((screen, i) => live[i] === screen)) return;
        const kept = framed.filter((screen) => screens.includes(screen) && !live.includes(screen));
        set({ live, framed: [...live, ...kept] });
      },
      setMoving: (screen, moves) => {
        const was = get().moving;
        if (was.has(screen) === moves) return;
        const moving = new Set(was);
        if (moves) moving.add(screen);
        else moving.delete(screen);
        set({ moving });
      },
      setZoomHeld: (zoomHeld) => {
        if (get().zoomHeld !== zoomHeld) set({ zoomHeld });
      },
      letFrameGo: (screen) => {
        const { live, framed } = get();
        if (!live.includes(screen) && framed.includes(screen))
          set({ framed: framed.filter((each) => each !== screen) });
      },
      setStanding: (screen, standing) => {
        const was = get().standing;
        if (was.has(screen) === standing) return;
        const next = new Set(was);
        if (standing) next.add(screen);
        else next.delete(screen);
        set({ standing: next });
      },
      wake: (screen) => {
        const ready = (state: DesignSessionState) =>
          state.painted.has(screen) ? (frames.get(screen) ?? null) : null;
        const now = ready(get());
        if (now) return Promise.resolve(now);
        if (!get().screens.includes(screen)) return Promise.resolve(null);
        const release = get().keepAwake(screen);
        return new Promise((resolve) => {
          const done = (port: FramePort | null) => {
            stop();
            clearTimeout(timer);
            release();
            resolve(port);
          };
          const stop = store.subscribe((state) => {
            const port = ready(state);
            if (port) done(port);
          });
          const timer = setTimeout(() => done(null), WAKES_WITHIN_MS);
        });
      },
      hitAt: async (screen, point) => {
        // Each round waits on an event (a frame painted, its answer, its going): no clock.
        for (;;) {
          const port = await get().wake(screen);
          if (!port) return null;
          const chain = await port.hit(point);
          if (chain !== null) return chain;
        }
      },
      keepAwake: (screen) => {
        set({ woken: [...get().woken, screen] });
        let held = true;
        return () => {
          if (!held) return;
          held = false;
          const woken = [...get().woken];
          const at = woken.indexOf(screen);
          if (at < 0) return;
          woken.splice(at, 1);
          set({ woken });
        };
      },
      walked: (screen, walk) => {
        const hand = walk.hand ?? lastWriter.get(screen) ?? null;
        const now = performance.now();
        const was = hand === null ? undefined : walking.get(hand);
        const beside =
          walk.animated &&
          was !== undefined &&
          was.screen !== screen &&
          now - was.from < WRITTEN_TOGETHER_MS;
        if (hand !== null && walk.animated && !beside) walking.set(hand, { screen, from: now });
        const length = walk.animated ? walkLength(walk) : 0;
        if (walk.animated) walkIn(screen, length);
        if (drawingIn.has(screen)) holdDrawingIn(screen, length + DRAWN_IN_REST_MS);
        for (const listener of walkers) listener(screen, { ...walk, beside });
      },
      writerOf: (screen) => lastWriter.get(screen) ?? null,
      drawnFrom: (screen) => unseen.get(screen) ?? null,
      openedOn: (screen) => {
        unseen.delete(screen);
      },
      onWalk: (listener) => {
        walkers.add(listener);
        return () => {
          walkers.delete(listener);
        };
      },
    };
  });
  /**
   * Aims the view at the held look; false where it is refused (`keptViewOpens`), judged only once
   * its page is placed at its measured height in the measured room, and then let go either way:
   * refused, the design opens as a fresh one; taken, once the canvas is shown, the view is the
   * person's, and a page moved later by anybody moves on it, never the view with the page. Until
   * then the view is the look's as far as it is known, and nothing else moves it.
   */
  function aimHeld(state: DesignSessionState): boolean {
    const look = lookHeld!;
    const view = lookView(state, look);
    if (view === null) {
      // Its page is gone, or not placed yet.
      if (state.screens.length > 0) {
        lookHeld = null;
        return false;
      }
      if (state.viewOwner !== "person") store.setState({ viewOwner: "person" });
      return true;
    }
    const judged = roomKnown && state.heights.has(look.s);
    if (judged && lookOpens(state, look) === null) {
      lookHeld = null;
      return false;
    }
    const same =
      view.zoom === state.view.zoom &&
      Math.abs(view.x - state.view.x) < 0.5 &&
      Math.abs(view.y - state.view.y) < 0.5;
    heldView = same ? state.view : view;
    if (judged && state.shown) lookHeld = null;
    if (!same || state.viewOwner !== "person")
      store.setState({ view: heldView, viewOwner: "person" });
    return true;
  }
  store.subscribe((now, before) => {
    if (lookHeld === null) return;
    const settles =
      now.viewport !== before.viewport ||
      now.insetLeft !== before.insetLeft ||
      now.insetRight !== before.insetRight ||
      now.insetBottom !== before.insetBottom ||
      now.places !== before.places ||
      now.heights !== before.heights;
    if (!settles) {
      if (now.view !== before.view && now.view !== heldView) lookHeld = null;
      return;
    }
    // Refused once it is known: the design opens as a fresh one.
    if (!aimHeld(now)) now.openView();
  });
  store.getState().sync(source);
  return store;
}

/**
 * Which pictures and fonts a design holds, each as it stands and where it loads from: another key,
 * another file, state of one, or an address the Mate renewed before the one it gave died.
 */
const assetsKey = (assets: DesignSource["assets"]) =>
  [...assets].map(([file, asset]) => `${file}@${asset.revision}@${asset.url}`).join("\n");

/** A picture, video or font is the Mate's to store: away, it is not added at all, and said so. */
const awayWithFile = () =>
  new Error("Not added: pictures, videos and fonts go in only while the Mate can be reached.");

/** Whether what was overruled is still so where the file reads `now`: neither back nor changed again. */
function asideStands({ file, theirs, mine }: FileAside, now: string): boolean {
  const again = joinFile(file, theirs, mine, now);
  return (
    again !== null && again.met.length === 0 && joinFile(file, theirs, now, mine)?.text !== now
  );
}

/** The same edits with their elements named in a later text; null when one is gone. */
/**
 * A change of look to what is chosen, made to what is chosen with it on other pages too: the same
 * properties on each of them, as one step. Anything else changes the page in hand only.
 */
/**
 * The size a loose text's page takes from its words as its frame drew them, where it differs from
 * the page's; null where the page is no loose text that hugs its words, or the frame has not drawn
 * them yet.
 */
function huggedSize(
  state: DesignSession,
  screen: string,
  boxes: Readonly<Record<NodeId, SeenBox>>,
): { width: number; height: number } | null {
  const tree = state.mayEdit ? state.tree(screen) : null;
  const theme = state.files.get(THEME_FILE)?.text ?? null;
  const thing = tree ? looseThingOf(tree, theme) : null;
  const box = thing === null ? undefined : boxes[thing];
  if (!tree || thing === null || !box || !hugsWords(tree, thing, theme)) return null;
  const width = Math.max(1, Math.ceil(box.width));
  const height = Math.max(1, Math.ceil(box.height));
  return width === tree.head.width && height === tree.head.height ? null : { width, height };
}

function alsoChanges(
  state: DesignSessionState,
  screen: string,
  edits: ReadonlyArray<ScreenEdit>,
): ReadonlyArray<FileChange> {
  const selection = state.selection;
  if (selection.kind !== "nodes" || selection.screen !== screen || !selection.also) return [];
  const chosen = new Set(selection.nodes);
  const looks = edits.flatMap((edit) =>
    (edit.kind === "style" || edit.kind === "attribute") &&
    edit.nodes.every((node) => chosen.has(node) && !node.includes("/"))
      ? [edit]
      : [],
  );
  if (looks.length !== edits.length) return [];
  const theme = state.files.get(THEME_FILE)?.text ?? null;
  return selection.also.flatMap((page) => {
    const nodes = page.nodes.filter((node) => !node.includes("/"));
    if (nodes.length === 0) return [];
    return [
      {
        file: page.screen,
        apply: (text) => {
          let now = text;
          for (const edit of looks) {
            now = now === null ? null : (applyEdit(now, { ...edit, nodes }, theme)?.text ?? null);
          }
          return now ?? undefined;
        },
        refused: "What was chosen on another page was changed meanwhile, so it stayed as it was.",
      },
    ];
  });
}

// ── React ──────────────────────────────────────────────────────────────────────────────────────

export const DesignSessionContext = createContext<DesignSessionStore | null>(null);

export function useDesignSessionStore(): DesignSessionStore {
  const store = useContext(DesignSessionContext);
  if (!store) throw new Error("useDesignSession needs a DesignCanvas around it.");
  return store;
}

/**
 * How the side sheet reads the session (`useSheetSession`): what it draws comes from this reading,
 * while the session itself, the one everything is kept by and acted on, stays the canvas's own.
 * Nothing outside this module holds the reading, so nothing can keep a thing by it.
 */
const SheetReadingContext = createContext<DesignSessionStore | null>(null);

/** Its children draw the session as the side sheet reads it; they act on the session itself. */
export function SheetReading({ children }: { readonly children: ReactNode }) {
  const reading = useSheetSession(useDesignSessionStore());
  return createElement(SheetReadingContext, { value: reading }, children);
}

/** The session as this part draws it: the sheet's reading inside the sheet, else the session. */
function useSessionReading(): DesignSessionStore {
  const session = useDesignSessionStore();
  return useContext(SheetReadingContext) ?? session;
}

/** The elements whose looks the side sheet shows for a selection: its nodes, or one page's body. */
export function lookedFor(
  state: DesignSession,
): { readonly screen: string; readonly nodes: ReadonlyArray<NodeId> } | null {
  const selection = state.selection;
  if (selection.kind === "nodes") return { screen: selection.screen, nodes: selection.nodes };
  if (selection.kind === "screens" && selection.screens.length === 1) {
    const screen = selection.screens[0]!;
    const tree = state.tree(screen);
    return tree ? { screen, nodes: [tree.body] } : null;
  }
  return null;
}

/** Whether the looks of what is chosen are measured: a page woken from its picture brings them late. */
function lookedAt(state: DesignSession): boolean {
  const wanted = lookedFor(state);
  return (
    wanted === null || wanted.nodes.every((node) => state.looks.some((look) => look.node === node))
  );
}

/**
 * The session as a side sheet reads it: while a hand moves elements, as it stood when the hand
 * took them; a new choice once its looks are measured (a page woken from its picture answers some
 * 250 ms later). Nothing the sheet shows changes under a move or ahead of its values, so it renders
 * nothing in the drag's frames, and it changes once, whole: its head with its values.
 */
function useSheetSession(store: DesignSessionStore): DesignSessionStore {
  return useMemo(() => {
    let shown = store.getState();
    const held = (state: DesignSession) =>
      state.drag?.kind === "move" || (state.selection !== shown.selection && !lookedAt(state));
    let pinned = false;
    const listeners = new Set<(state: DesignSession, previous: DesignSession) => void>();
    let stop: (() => void) | null = null;
    return {
      getState: () => (stop === null ? store.getState() : shown),
      getInitialState: store.getInitialState,
      setState: store.setState,
      subscribe: (listener) => {
        if (stop === null) {
          shown = store.getState();
          stop = store.subscribe((state) => {
            // Held, its chosen page's tree is the one its selection names things in.
            if (held(state)) {
              if (!pinned && state.drag?.kind === "move") {
                const { selection, tree } = shown;
                const screen = selection.kind === "nodes" ? selection.screen : null;
                const own = screen === null ? null : tree(screen);
                shown = { ...shown, tree: (one) => (one === screen ? own : tree(one)) };
                pinned = true;
              }
              return;
            }
            if (state === shown) return;
            pinned = false;
            const previous = shown;
            shown = state;
            for (const each of listeners) each(state, previous);
          });
        }
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
          if (listeners.size > 0 || stop === null) return;
          stop();
          stop = null;
        };
      },
    };
  }, [store]);
}

/** Reads one narrow slice; a component re-renders only when its slice changes. */
export function useDesignSession<T>(selector: (session: DesignSession) => T): T {
  return useStore(useSessionReading(), selector);
}

/** A screen's box with its measured height: compared by its figures, so it renders only on a move. */
/** Where a page is shown now (`shownBox`): what is drawn on it stands by this. */
export function useScreenBox(screen: string | null): Box | null {
  return useStore(
    useSessionReading(),
    useShallow((s: DesignSession) => (screen === null ? null : shownBox(s, screen))),
  );
}
