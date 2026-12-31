/**
 * What the canvas and a screen's frame say to each other. A screen draws in its own sandboxed
 * `<iframe sandbox="allow-scripts">`, so the two only talk by `postMessage`; the frame's runtime
 * (`runtime.ts`) answers from inside. Every message the canvas reads is checked for its source
 * window and its shape (`readFrameMessage`): a screen's own script may post anything.
 *
 * Coordinates are the screen's own CSS pixels from its top left, as its page lays out at width
 * `ScreenHead.width`; the canvas places and scales them.
 */
import type { Box, NodeId, Point } from "@t3tools/shared/design/model";
import type { Piece } from "../stage/closePiece";

/** Marks every message of this protocol, both ways. */
export const FRAME_PROTOCOL = "mate-design-frame/1";

/** What the canvas tells a frame. */
export type ToFrame =
  /**
   * The screen's new text, composed: the frame changes its page in place, never loads again.
   * New elements draw in, moved ones ease to their place, changed colours ease.
   */
  | {
      readonly kind: "morph";
      /** The theme's and the screen's web-font imports, as a plain style before Tailwind's. */
      readonly imports: string;
      readonly styles: string;
      readonly bodyAttributes: Readonly<Record<string, string>>;
      readonly body: string;
      /** Its viewport's words: a frame that drew another page before stands this one as it names. */
      readonly viewport: string;
      /** The page's `data-` attributes on `<html>`: the theme shown and any other axis. */
      readonly html: Readonly<Record<string, string>>;
      /**
       * False when the person made the change, or asked for less motion: it lands at once.
       */
      readonly animate: boolean;
      /** Somebody else made the change: the frame says where it landed (`walk`). */
      readonly marked: boolean;
      /** Whose hand made the change, said back with its walk: each hand walks its own. */
      readonly hand?: string;
      /** Which text this page is: the frame says it back with every answer. */
      readonly version: number;
      /**
       * The element written in, as this page names it; null: it is gone from the page (the field
       * stands until it is left). Absent: nothing is written in here.
       */
      readonly editing?: NodeId | null;
      /**
       * A drag was let go into this page: the frame says `landed` before it paints it, its boxes
       * measured for the elements watched next, so what the canvas draws around it comes along.
       */
      readonly landing?: true;
    }
  /** Which elements lie under a point, for a press or the pointer passing. */
  | { readonly kind: "hit"; readonly id: number; readonly x: number; readonly y: number }
  /** The elements whose boxes the canvas draws over: the frame answers them again at each change. */
  | { readonly kind: "watch"; readonly nodes: ReadonlyArray<NodeId> }
  /**
   * Their computed look, for the inspector and the text editor. `laid`: their boxes as the page
   * lays them out, what moves them only to be seen (a drag's room among siblings, a held
   * element's travel, a transform) left out: where a drop among them is judged. `brief`: only
   * their boxes, their parent's layout and their `position` (where a drop among a box's children
   * goes), the rest left empty: a box may hold thousands.
   */
  | {
      readonly kind: "styles";
      readonly id: number;
      readonly nodes: ReadonlyArray<NodeId>;
      readonly laid?: true;
      readonly brief?: true;
    }
  /**
   * The values a press just set (an arrow), each element's, shown at once while the page that
   * holds them is on its way: set inline, and gone with the next change of the page, which holds
   * the same values.
   */
  | {
      readonly kind: "pressed";
      readonly looks: Readonly<Record<NodeId, Readonly<Record<string, string | null>>>>;
    }
  /**
   * A look shown while a hand drags or a value is scrubbed, never written: CSS properties set
   * inline on the elements. An empty `set` takes every preview away.
   */
  | {
      readonly kind: "preview";
      readonly nodes: ReadonlyArray<NodeId>;
      readonly set: Readonly<Record<string, string | null>>;
      /** A copy is dragged (⌥): the elements stay as they are, and a stand-in of each takes `set`. */
      readonly copy?: boolean;
      /**
       * The elements are held and travel: a stand-in of each takes `set`, drawn in front of the
       * whole page (never behind a later section, never cut by its parent); the element keeps its
       * room, unseen.
       */
      readonly lift?: boolean;
      /** Attributes shown meanwhile, by element: a joined shape's outline as its part moves. */
      readonly attributes?: Readonly<Record<NodeId, Readonly<Record<string, string>>>>;
      /**
       * With no nodes: the hand let go into a change; what it shows stays until the next page,
       * which holds the change and takes it away as it comes.
       */
      readonly keep?: true;
    }
  /**
   * Elements a drag makes room among, by their offsets: each eases there, one left out eases
   * home. The file's next change puts every one back as written.
   */
  | {
      readonly kind: "arrange";
      readonly moves: Readonly<Record<NodeId, readonly [x: number, y: number]>>;
    }
  /**
   * What somebody else drags, by how far, and the values they change by hand (`looks`: a size, a
   * radius, a colour dragged), as their room says it (neither: nothing any more). `landing`: let
   * go, it stands there until the page's next change, which holds it, this many ms at most. `ease`: broken off, what it
   * showed goes back calmly. Never over what this person's own hand holds or writes in; never in
   * the looks' boxes.
   */
  | {
      readonly kind: "carried";
      readonly who: string;
      readonly moves: Readonly<Record<NodeId, readonly [x: number, y: number]>>;
      readonly looks?: Readonly<Record<NodeId, Readonly<Record<string, string | null>>>>;
      readonly landing?: number;
      readonly ease?: boolean;
    }
  /**
   * The words others type in an element, as their room says it: one `line` an element, every
   * typist's change laid in it by the canvas, which alone says when nothing heard stands any more
   * (`lineNow`). No `node`: the page's own words again.
   */
  | {
      readonly kind: "heard";
      readonly line: string;
      readonly node: NodeId | null;
      readonly words?: string;
    }
  /**
   * This element is written in where it stands: editable, the caret at `at` (the screen's own
   * pixels; none: every word chosen). With `node` null it is left, and drawn as the page has it.
   */
  | {
      readonly kind: "text-edit";
      readonly node: NodeId | null;
      /**
       * The design id of the element the canvas means: written in only where the page holds an
       * element of that id, never in one standing at its place; until it holds one, the field
       * waits, and what is typed meanwhile is kept for it.
       */
      readonly id?: string;
      readonly at?: Point;
      /** Copies of its words drawn for effect (`twins.ts`): their words follow what is typed. */
      readonly twins?: ReadonlyArray<NodeId>;
    }
  /**
   * The page's words under the element written in changed: `html` (tags and words as `typed` says
   * them) is what it holds now, laid with what was typed, and the caret stands after `caret`
   * letters, what she chose reaching back to `anchor` letters where she chose some; refused where
   * the holding said last is not `seq`.
   */
  | {
      readonly kind: "text-take";
      readonly html: string;
      readonly caret: number;
      readonly anchor?: number;
      readonly seq: number;
      /** It lays her own look, pressed last: her ⌘Z and ⇧⌘Z go to the canvas until she types. */
      readonly mark?: true;
    }
  /**
   * Words typed before the element written in had the keys: they go in at its caret; a field
   * that waits for its element takes them as it opens. `ends`: an Escape (or Enter) came after
   * them, which ends the writing as that key in the field does. `for`: the design id of the text
   * they were typed for (from the Text tool's press, before its field stood): only its field
   * takes them, kept until it is asked.
   */
  | {
      readonly kind: "text-insert";
      readonly words: string;
      readonly ends?: true;
      readonly for?: string;
    }
  /** A ⌫ (or ⌦) that reached the canvas while a text was open: it acts in her words. */
  | { readonly kind: "text-delete"; readonly forward: boolean; readonly for?: string }
  /** A press (or its drag) of the canvas's hand on the words written in: the caret goes there. */
  | {
      readonly kind: "text-point";
      readonly phase: "down" | "move";
      readonly x: number;
      readonly y: number;
      /** A double press chooses the word, a triple every word. */
      readonly count: number;
      readonly shift: boolean;
    }
  /**
   * Show components' empty places as spots: every one (`all`, while a component is dragged over
   * the canvas) and those of these instances (the one selected).
   */
  | { readonly kind: "places"; readonly all: boolean; readonly nodes: ReadonlyArray<NodeId> }
  /**
   * Whether the page stands still (`pagesMoving`): its endless animations, videos, timers, frames
   * and clock held where they are, a change still drawn (without easing) and run in; a frame runs in
   * from its load and then stands until told it moves.
   */
  | { readonly kind: "sleep"; readonly asleep: boolean }
  /**
   * Somebody draws in the design: a component used before it is drawn stands as a calm empty
   * place, never as missing. Never said (an exported page, Play, a shared link): it is missing.
   */
  | { readonly kind: "drawing"; readonly on: boolean }
  /** Its page as it stands, for a still picture of the screen elsewhere (`FromFrame.page`). */
  | { readonly kind: "page"; readonly id: number }
  /** A picture of the page drawn by itself, `width` px wide (`FromFrame.still`). */
  /**
   * `frame`: the size its frame was just given, CSS px: a frame of another origin hears it a moment
   * later, and the page is drawn only once it stands so.
   */
  | {
      readonly kind: "still";
      readonly id: number;
      readonly width: number;
      readonly frame?: { readonly width: number; readonly height: number };
      /** The design's own pictures as the app read them (`stage/ownPictures.ts`): drawn without a read of its own. */
      readonly pictures?: ReadonlyArray<HandedPicture>;
      /** Only this part of the page, at its own scale (`stage/closePiece.ts`); `width` is then its pixels'. */
      readonly piece?: Piece;
    };

/** A picture of the design's own folder: the address its pages load it from, and its bytes. */
export interface HandedPicture {
  readonly address: string;
  readonly revision: string;
  readonly blob: Blob;
}

/** One element under a point, outermost first in `FromFrame.hit`. */
export interface HitNode {
  readonly node: NodeId;
  readonly box: Box;
  /** Under the point stands this instance's empty place for content, by its name (`""`: the default). */
  readonly place?: string;
  /** In a component's card, under the point stands this other variant's drawing (`ghost`). */
  readonly variant?: string;
  /** Inside an instance, the component's element under the point: its node in the component. */
  readonly inner?: { readonly node: NodeId; readonly box: Box };
}

/**
 * An element's box in the page as measured, round all it draws. A turned one also says its turn
 * (degrees, clockwise) and its own width and height: its own box shares the measured box's
 * middle, and the canvas draws its frame and handles turned with it.
 */
export interface SeenBox extends Box {
  readonly turned?: { readonly angle: number; readonly width: number; readonly height: number };
}

/** The parts of an element's computed look the canvas and the inspector read. */
export interface NodeLook {
  readonly node: NodeId;
  readonly box: Box;
  /** Its parent's layout, for dragging: `flex` with its direction, `grid`, or plain flow. */
  readonly parentLayout: "row" | "column" | "grid" | "flow";
  /** `static`, `relative`, `absolute`, … */
  readonly position: string;
  /** Selected properties of `getComputedStyle`, by CSS name. */
  readonly style: Readonly<Record<string, string>>;
  /**
   * The values the file itself sets, as written (`var(--color-brand)`, `1.5rem`): from the rules
   * its classes match and its own `style`, by longhand CSS name. A property left alone is missing.
   */
  readonly declared: Readonly<Record<string, string>>;
  /**
   * The one colour behind its words, as `rgb()`: its own ground or its nearest ancestor's that
   * paints one, see-through ones laid over the ground below; null where a picture or a gradient
   * stands in between.
   */
  readonly ground: string | null;
  /** Its parent element, which decides what its size and place mean; null for the body. */
  readonly parent: {
    readonly box: Box;
    readonly display: string;
    readonly flexDirection: string;
    readonly alignItems: string;
    readonly position: string;
    /** Its computed `filter`: a mask group's shadow stands on its wrapper (`paint/masks.ts`). */
    readonly filter: string;
  } | null;
}

/**
 * One stop of a walk: where somebody else's change landed, in reading order. `at` is when the
 * pointer reaches it, `span` how long its act there lasts (words typed), both in ms after the
 * walk's message; a still walk (less motion) has both 0. Boxes are the page's, as they stand once
 * drawn.
 */
export interface WalkStep {
  /** Drawn in, changed (a colour: `colour`), words typed, or taken away. */
  readonly kind: "add" | "change" | "colour" | "type" | "remove";
  readonly at: number;
  readonly span: number;
  readonly box: Box;
  /** The lines typed words fill, in order. */
  readonly lines?: ReadonlyArray<Box>;
}

const WALK_KINDS = new Set(["add", "change", "colour", "type", "remove"]);
/**
 * The latest a walk's step may come, from the walk's start: past the longest walk a frame lays
 * out (a whole page, section after section, its `WALK_MS`), so every step keeps its own time.
 */
const WALK_AT_MOST_MS = 15_000;

/** What a frame tells the canvas. */
export type FromFrame =
  /** The runtime is up and has drawn its first page. */
  | { readonly kind: "ready" }
  /** The page is whole: loaded, its fonts in, every picture it draws come or failed. */
  | { readonly kind: "whole" }
  /** Whether something moves in it for good (an endless animation, a video playing): said when whole and after each change. */
  | { readonly kind: "moves"; readonly moves: boolean }
  /** A change is drawn, its styles built: what is measured now is the new text's. */
  | { readonly kind: "drawn"; readonly version: number }
  /** A page a drag was let go into stands, not yet painted: its boxes were said just before. */
  | { readonly kind: "landed" }
  /** The page's content height changed: a screen without a height in its viewport follows it. */
  | { readonly kind: "height"; readonly height: number }
  /**
   * The page is laid out with its fonts, its pictures maybe still loading: as tall as it holds then.
   * Said as it first stands and after each change is drawn, so its box stands at its height before
   * its picture is drawn.
   */
  | { readonly kind: "laid"; readonly height: number }
  /** Under the point, outermost to deepest; empty over the page's own ground. */
  | {
      readonly kind: "hit";
      readonly id: number;
      /** The version of the page it answered from: its element names are that text's. */
      readonly version: number;
      readonly chain: ReadonlyArray<HitNode>;
    }
  /** The watched elements' boxes, sent after every change of layout. A gone element is absent. */
  | {
      readonly kind: "boxes";
      readonly version: number;
      readonly boxes: Readonly<Record<NodeId, SeenBox>>;
    }
  | {
      readonly kind: "styles";
      readonly id: number;
      readonly version: number;
      readonly looks: ReadonlyArray<NodeLook>;
    }
  /**
   * Somebody else's change, walked: the frame draws each step in as `at` comes, so the writer's
   * pointer on the canvas can travel the same steps as one motion.
   */
  | {
      readonly kind: "walk";
      readonly version: number;
      readonly animated: boolean;
      readonly steps: ReadonlyArray<WalkStep>;
      /** The hand whose change it is, as its change said it (`morph.hand`). */
      readonly hand?: string;
    }
  /**
   * The page as it stands, still: its elements and the rules built for them, no script. Whoever
   * shows it loads nothing and builds nothing, so a small picture of the screen costs no second
   * build of its page.
   */
  | { readonly kind: "page"; readonly id: number; readonly page: string }
  /**
   * The page as a picture of itself, drawn by the browser (HTML-in-Canvas), with the CSS px of
   * what it shows; a null bitmap where this browser cannot draw a page so, or it did not in time.
   */
  | {
      readonly kind: "still";
      readonly id: number;
      readonly version: number;
      readonly bitmap: ImageBitmap | null;
      readonly page: { readonly width: number; readonly height: number } | null;
      /** The height of what the page holds, as `height` says it. */
      readonly holds: number | null;
      /** False when a picture of another site that could not be read is left out of it. */
      readonly whole: boolean;
      /**
       * Taken with every face the page's letters use and every picture it shows in: only such a
       * picture, and the height it holds then, is kept or replaces a guess. False from a runtime
       * that does not say.
       */
      readonly settled: boolean;
    }
  /** A picture, font or stylesheet the page could not load. */
  | { readonly kind: "asset-error"; readonly url: string }
  /**
   * What the element written in holds, as tags and words only (`data-node` names its inline
   * elements as the page `laid` named them; `data-kept` a thing among the words): at once, at
   * every change, and once it is left by a key (`key`: Escape or Enter) or by the focus (`left`).
   */
  | {
      readonly kind: "typed";
      readonly laid: number;
      readonly html: string;
      /** The how-many-th holding said; `took`: the one a `text-take` made. */
      readonly seq: number;
      readonly took?: true;
      /** Letters before the caret (a line break one), where it stands in the element. */
      readonly caret?: number;
      /** Letters before the other end of what is chosen, where some is. */
      readonly anchor?: number;
      readonly done?: "key" | "left";
    }
  /**
   * ⌘B, ⌘I or ⌘U pressed while writing, right after the holding and caret it acts on are said
   * (`typed`): the canvas puts the look on what is chosen. `base`: the element's own look then.
   */
  | {
      readonly kind: "mark";
      readonly toggle: "bold" | "italic" | "underline";
      readonly base: Readonly<Record<string, string>>;
    }
  /**
   * ⌘K pressed while writing, right after the holding and caret are said (`typed`): a link on what
   * is chosen. `box`: where the chosen words stand on the page (the field's, with none chosen).
   */
  | { readonly kind: "link"; readonly box: Box }
  /** A key of the canvas's own pressed while writing (its zoom): the canvas does what it does. */
  | {
      readonly kind: "key";
      readonly key: string;
      readonly code: string;
      readonly shift: boolean;
      readonly alt: boolean;
      readonly meta: boolean;
      readonly ctrl: boolean;
    };

interface Envelope<T> {
  readonly protocol: typeof FRAME_PROTOCOL;
  readonly message: T;
}

export const frameEnvelope = <T extends ToFrame | FromFrame>(message: T): Envelope<T> => ({
  protocol: FRAME_PROTOCOL,
  message,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const isBox = (value: unknown): value is Box =>
  isRecord(value) &&
  isNumber(value.x) &&
  isNumber(value.y) &&
  isNumber(value.width) &&
  isNumber(value.height);

/** The page version an answer names; a frame from before versions answers the first page's. */
const versionOf = (message: Record<string, unknown>) =>
  typeof message.version === "number" && Number.isInteger(message.version) ? message.version : 0;

const strings = (record: Record<string, unknown>): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(record))
    if (typeof value === "string") out[name] = value;
  return out;
};

/**
 * A frame's message, or null when it is not one: checked whole, since the page's own scripts can
 * post the same window anything. The caller checks the source window first.
 */
export function readFrameMessage(data: unknown): FromFrame | null {
  if (!isRecord(data) || data.protocol !== FRAME_PROTOCOL || !isRecord(data.message)) return null;
  const message = data.message;
  switch (message.kind) {
    case "ready":
      return { kind: "ready" };
    case "whole":
      return { kind: "whole" };
    case "moves":
      return { kind: "moves", moves: message.moves === true };
    case "typed":
      return typeof message.html === "string" && isNumber(message.laid) && isNumber(message.seq)
        ? {
            kind: "typed",
            laid: message.laid,
            html: message.html,
            seq: message.seq,
            ...(message.took === true ? { took: true as const } : {}),
            ...(isNumber(message.caret) ? { caret: message.caret } : {}),
            ...(isNumber(message.anchor) ? { anchor: message.anchor } : {}),
            ...(message.done === "key" || message.done === "left" ? { done: message.done } : {}),
          }
        : null;
    case "link":
      return isBox(message.box) ? { kind: "link", box: message.box } : null;
    case "mark":
      return message.toggle === "bold" ||
        message.toggle === "italic" ||
        message.toggle === "underline"
        ? {
            kind: "mark",
            toggle: message.toggle,
            base: isRecord(message.base) ? strings(message.base) : {},
          }
        : null;
    case "key":
      return typeof message.key === "string" && typeof message.code === "string"
        ? {
            kind: "key",
            key: message.key,
            code: message.code,
            shift: message.shift === true,
            alt: message.alt === true,
            meta: message.meta === true,
            ctrl: message.ctrl === true,
          }
        : null;
    case "drawn":
      return { kind: "drawn", version: versionOf(message) };
    case "landed":
      return { kind: "landed" };
    case "height":
      return isNumber(message.height) && message.height >= 0
        ? { kind: "height", height: message.height }
        : null;
    case "laid":
      return isNumber(message.height) && message.height >= 0
        ? { kind: "laid", height: message.height }
        : null;
    case "hit": {
      if (!isNumber(message.id) || !Array.isArray(message.chain)) return null;
      const chain: HitNode[] = [];
      for (const entry of message.chain) {
        if (!isRecord(entry) || typeof entry.node !== "string" || !isBox(entry.box)) return null;
        chain.push({
          node: entry.node,
          box: entry.box,
          ...(typeof entry.place === "string" ? { place: entry.place } : {}),
          ...(typeof entry.variant === "string" ? { variant: entry.variant } : {}),
          ...(isRecord(entry.inner) &&
          typeof entry.inner.node === "string" &&
          isBox(entry.inner.box)
            ? { inner: { node: entry.inner.node, box: entry.inner.box } }
            : {}),
        });
      }
      return { kind: "hit", id: message.id, version: versionOf(message), chain };
    }
    case "boxes": {
      if (!isRecord(message.boxes)) return null;
      const boxes: Record<NodeId, SeenBox> = {};
      for (const [node, box] of Object.entries(message.boxes)) {
        if (!isBox(box)) return null;
        const turned = "turned" in box && isRecord(box.turned) ? box.turned : null;
        boxes[node] = {
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
          ...(turned && isNumber(turned.angle) && isBox({ ...turned, x: 0, y: 0 })
            ? {
                turned: {
                  angle: turned.angle,
                  width: turned.width as number,
                  height: turned.height as number,
                },
              }
            : {}),
        };
      }
      return { kind: "boxes", version: versionOf(message), boxes };
    }
    case "styles": {
      if (!isNumber(message.id) || !Array.isArray(message.looks)) return null;
      const looks: NodeLook[] = [];
      for (const look of message.looks) {
        if (
          !isRecord(look) ||
          typeof look.node !== "string" ||
          !isBox(look.box) ||
          typeof look.position !== "string" ||
          !isRecord(look.style) ||
          (look.parentLayout !== "row" &&
            look.parentLayout !== "column" &&
            look.parentLayout !== "grid" &&
            look.parentLayout !== "flow")
        ) {
          return null;
        }
        const parent = look.parent;
        if (
          parent !== null &&
          !(
            isRecord(parent) &&
            isBox(parent.box) &&
            typeof parent.display === "string" &&
            typeof parent.flexDirection === "string" &&
            typeof parent.alignItems === "string" &&
            typeof parent.position === "string" &&
            typeof parent.filter === "string"
          )
        ) {
          return null;
        }
        looks.push({
          node: look.node,
          box: look.box,
          parentLayout: look.parentLayout,
          position: look.position,
          style: strings(look.style),
          declared: isRecord(look.declared) ? strings(look.declared) : {},
          ground: typeof look.ground === "string" ? look.ground : null,
          parent:
            parent === null
              ? null
              : {
                  box: parent.box as Box,
                  display: parent.display as string,
                  flexDirection: parent.flexDirection as string,
                  alignItems: parent.alignItems as string,
                  position: parent.position as string,
                  filter: parent.filter as string,
                },
        });
      }
      return { kind: "styles", id: message.id, version: versionOf(message), looks };
    }
    case "walk": {
      if (!Array.isArray(message.steps) || typeof message.animated !== "boolean") return null;
      const steps: WalkStep[] = [];
      for (const step of message.steps.slice(0, 120)) {
        if (
          !isRecord(step) ||
          typeof step.kind !== "string" ||
          !WALK_KINDS.has(step.kind) ||
          !isNumber(step.at) ||
          !isNumber(step.span) ||
          !isBox(step.box)
        ) {
          return null;
        }
        const lines = Array.isArray(step.lines) ? step.lines.filter(isBox).slice(0, 12) : [];
        steps.push({
          kind: step.kind as WalkStep["kind"],
          at: Math.min(Math.max(0, step.at), WALK_AT_MOST_MS),
          span: Math.min(Math.max(0, step.span), 2000),
          box: step.box,
          ...(lines.length > 0 ? { lines } : {}),
        });
      }
      return {
        kind: "walk",
        version: versionOf(message),
        animated: message.animated,
        steps,
        ...(typeof message.hand === "string" ? { hand: message.hand } : {}),
      };
    }
    case "page":
      return isNumber(message.id) && typeof message.page === "string"
        ? { kind: "page", id: message.id, page: message.page }
        : null;
    case "still": {
      if (!isNumber(message.id)) return null;
      const bitmap =
        typeof ImageBitmap !== "undefined" && message.bitmap instanceof ImageBitmap
          ? message.bitmap
          : null;
      const page = message.page;
      const size =
        isRecord(page) && isNumber(page.width) && isNumber(page.height) && page.width > 0
          ? { width: page.width, height: page.height }
          : null;
      return {
        kind: "still",
        id: message.id,
        version: versionOf(message),
        bitmap: bitmap && size ? bitmap : null,
        page: bitmap && size ? size : null,
        holds: isNumber(message.holds) && message.holds >= 0 ? message.holds : null,
        whole: message.whole !== false,
        settled: message.settled === true,
      };
    }
    case "asset-error":
      return typeof message.url === "string" ? { kind: "asset-error", url: message.url } : null;
    default:
      return null;
  }
}
