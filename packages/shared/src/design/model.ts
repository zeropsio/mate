/**
 * The words a design's code shares: what a screen's file reads as, and what may be done to it.
 * The file's text is the truth; everything here is read from it and written back into it.
 */

import type { HoldsSaid } from "./holds.ts";
import type { ScreenSource } from "./tree.ts";

/** A text file of a design as it stands: `home.html`, `theme.css`, `parts/button.html`. */
export interface DesignText {
  readonly file: string;
  /** Names exactly this text; a write names the revision it was made from. */
  readonly revision: string;
  readonly text: string;
  /**
   * Who made the change that brought this text, as the Mate's server says on a change: a person
   * through it, another Mate of the project (`project`), the server itself; absent: found on disk
   * with nobody writing through the server, so the Mate's own agent.
   */
  readonly by?: "person" | "project" | "server" | undefined;
  /** With `project`: whose save it came in with, by name. */
  readonly who?:
    | ReadonlyArray<{
        readonly kind: "person" | "mate";
        readonly id: string;
        readonly name: string;
        /** A person's: the Mate they drew through, by its project. */
        readonly mate?: string;
      }>
    | undefined;
  /**
   * With no `by`: the conversation of the Mate whose agent wrote it, as the Mate took it from that
   * conversation's copy. Absent: none said (a hand outside the copies, a Mate before).
   */
  readonly conversation?: string | undefined;
  /** It came as an earlier state was brought back: the ISO time that state is of. */
  readonly back?: string | undefined;
  /** What this new screen was called here until another person's took its name. */
  readonly was?: string | undefined;
  /**
   * A page's or component's elements' ids in document order, as its Mate shows it: what a step's
   * ops name them by (SAVES-OPS.md §1). Absent from an older Mate.
   */
  readonly ids?: ReadonlyArray<string> | undefined;
  /**
   * The steps this text folds, and those its Mate let go, by their stamps (`holds.ts`): a canvas
   * folds over it only the steps it does not hold, and none let go. Absent from an older Mate.
   */
  readonly holds?: HoldsSaid | undefined;
  /**
   * Which make a page is, as its Mate's record folds it: the step that made it, or `before` where
   * it stood before every step the record holds. Absent from an older Mate.
   */
  readonly made?: { readonly seat: string; readonly clock: number } | "before" | undefined;
}

/**
 * Whether `next` tells nothing new of a file held: the same bytes and the same elements by id. A
 * page taken away and made again as it was has its bytes and other elements.
 */
export const toldAlready = (held: DesignText | undefined, next: DesignText | undefined): boolean =>
  held?.revision === next?.revision &&
  (next?.ids === undefined ||
    (held?.ids?.length === next.ids.length && next.ids.every((id, at) => held.ids![at] === id))) &&
  // The same text holding more steps is news: a canvas folds fewer over it.
  JSON.stringify(held?.holds) === JSON.stringify(next?.holds);

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Box extends Point {
  readonly width: number;
  readonly height: number;
}

/** A page of the running app shown on the canvas beside the screens. */
/** A live page's picture: its file in the assets, the address taken, and when (ISO). */
export interface LivePicture {
  readonly file: string;
  readonly url: string;
  readonly at: string;
}

export interface LiveScreen extends Box {
  readonly id: string;
  /** The service it runs on and the page's path: never an address, which changes. */
  readonly service: string;
  readonly path: string;
  /**
   * A page of another site it shows instead (`https://stripe.com/pricing`), as its address line
   * was last given; `service` and `path` are empty then. Null: a page of the app.
   */
  readonly url: string | null;
  /**
   * Its last picture by the Mate's own browser (`assets/stripe-pricing.png`, its elements' boxes
   * inside it), the address it was taken at, and when: what a site that refuses framing shows,
   * and what pointing picks an element on.
   */
  readonly picture: LivePicture | null;
  readonly title: string | null;
  /**
   * The screen it was built from (`home.html`): it stands to the right of that screen, which it is
   * compared with, and moves with it. Null: it stands at its own place, or in the flow.
   */
  readonly screen: string | null;
  /**
   * Its `x` and `y` are a person's own place. Unplaced, it stands in the flow (`layDesign`): right
   * of its screen, or with no screen in a line of its own after the rest.
   */
  readonly placed: boolean;
}

/** A person's or an agent's note, pinned to the canvas or to an element of a screen. */
/** Who wrote a note or a reply: a person by their Zerops user id, a Mate by its project's. */
export interface NoteWriter {
  readonly kind: "person" | "mate";
  readonly id: string;
}

/**
 * The element a note is pinned to, as a reader finds it again in a later text of its screen: its tag
 * and its name, and which of the elements alike it is in reading order; the note stands at `dx`,
 * `dy` from its top left. A note whose element is gone stands at its own x and y.
 */
export interface NoteAnchor {
  readonly tag: string;
  readonly label: string;
  readonly nth: number;
  readonly dx: number;
  readonly dy: number;
}

export interface DesignNote extends Point {
  readonly id: string;
  readonly text: string;
  /** The writer's name as they were called then: what a reader without their identity sees. */
  readonly by: string;
  /** Who wrote it; absent in a note written before writers were kept, or by hand in the file. */
  readonly who?: NoteWriter | undefined;
  readonly anchor?: NoteAnchor | undefined;
  readonly at: string;
  /** The screen it is pinned to; x and y are then inside that screen. */
  readonly screen: string | null;
  readonly done: boolean;
  /** The colour its writer picked (`amber`, `sky`…); null for the first one. */
  readonly color: string | null;
  /** A picture in it, a file of the design's `assets/`; null for none. */
  readonly picture: string | null;
  /**
   * Drawn over the screens with the Marker: each line a run of `x, y` from the note's own place, in
   * the screen's pixels. Never part of a screen. The file holds them in `drawings`, by the note's id.
   */
  readonly lines?: ReadonlyArray<ReadonlyArray<number>> | undefined;
  /** The version of its screen it was tried on (`home.v3.html`): keeping that version settles it. */
  readonly copy?: string;
  readonly replies: ReadonlyArray<{
    /** Named by the step that added it (`s:<seat>:<clock>:<n>`); an older reply has none. */
    readonly id?: string;
    readonly by: string;
    readonly who?: NoteWriter | undefined;
    readonly at: string;
    readonly text: string;
  }>;
}

/**
 * A component of the design and the app's file it stands for: built from it or into it. A later
 * change on either side is seen against `at`.
 */
export interface DesignLink {
  /** The app's file, from the workspace root: `appdev/src/components/Button.tsx`. */
  readonly app: string;
  /**
   * Both sides when they were last seen in step, each its text's `textHash`: the canvas's record,
   * never the Mate's. Null until the canvas has seen them.
   */
  readonly at: { readonly part: string; readonly app: string } | null;
}

/** `design.json`: what no screen's own file can say. Every field may be missing from the file. */
export interface DesignManifest {
  readonly name: string | null;
  /** Where screens stand that a person put somewhere (or a tidy of a part of the design). */
  readonly places: Readonly<Record<string, Point>>;
  /**
   * Screens without a place stand in rows (`placeScreens`): the row they arrived in, named by when
   * it began, and their order in it. Laid out from the heights they show, so a page that grows
   * pushes the rows under it.
   */
  readonly rows: Readonly<Record<string, RowSpot>>;
  /**
   * The lines a person pulled out of the canvas's rulers onto a screen, by its file, in its own
   * pixels: the drawing hand's, never part of a screen, an export, a link or Play.
   */
  readonly guides: Readonly<Record<string, PageGuides>>;
  /**
   * The design's pages, each a name and its screens; the canvas shows one page at a time. Empty:
   * one page holds every screen. A screen no page names stands on the first.
   */
  readonly pages: ReadonlyArray<DesignPage>;
  /** Screens in slide order; empty: this design is no presentation. */
  readonly slides: ReadonlyArray<string>;
  readonly live: ReadonlyArray<LiveScreen>;
  readonly notes: ReadonlyArray<DesignNote>;
  /** The app's file its theme was brought in from (`app/src/app.css`): what differs is said again later. */
  readonly appTheme: string | null;
  /**
   * Each of its variables, in each theme, as the design and the app last held it alike, its value's
   * `textHash` by `--name` or `--name theme`: the canvas's record, never the Mate's. It tells which
   * side changed a value that differs now.
   */
  readonly appThemeAt: Readonly<Record<string, string>>;
  /**
   * The design whose components and variables this one uses, by its folder's name beside this one
   * (`brand` for `design/brand/`). Read, never copied: a change there shows here.
   */
  readonly library: string | null;
  /** This design offers its components and variables to the project's other designs. */
  readonly isLibrary: boolean;
  /** Its look (theme and components) is a style of the project: the style gallery shows it first. */
  readonly isStyle: boolean;
  /** Its components linked to the app's files, by the component's file: `parts/button.html`. */
  readonly links: Readonly<Record<string, DesignLink>>;
}

/** A screen's guides: `x` the upright ones, at that many pixels from its left; `y` the level ones. */
export interface PageGuides {
  readonly x: ReadonlyArray<number>;
  readonly y: ReadonlyArray<number>;
}

/** A page of a design: its name and the screens on it, by file. */
export interface DesignPage {
  readonly name: string;
  readonly screens: ReadonlyArray<string>;
}

/**
 * A screen's row and its place in it: `at`, when the row began (ms); `n`, its order there;
 * `wrap`, how wide its lines may run before they wrap (a tidy fits them to the view it was done
 * in), else about four desktop widths.
 */
export interface RowSpot {
  readonly at: number;
  readonly n: number;
  readonly wrap?: number;
}

/** What a screen's own `<title>` and `<meta name="viewport">` say. */
export interface ScreenHead {
  readonly title: string;
  readonly width: number;
  /** null: as tall as its content. */
  readonly height: number | null;
}

/** An element, named by its place in reading order in one revision of its file: `n0`, `n1`, … */
export type NodeId = string;

/** Offsets into the file's text: `[from, to)`. */
export type TextRange = readonly [from: number, to: number];

/** How an element lays out what it holds: along a row, down a column, a wrapping row, a grid. */
export type LayerFlow = "row" | "column" | "wrap" | "grid";

/** What an element is, as the one small mark before its name draws it. */
export type LayerKind =
  | "component"
  | "picture"
  | "icon"
  | "heading"
  | "text"
  | "link"
  | "button"
  | "field"
  | LayerFlow
  | "table"
  | "group"
  | "shape"
  | "line"
  /** What a mask group is masked by: its first child, unseen. */
  | "mask";

/**
 * Why a list of the page leaves an element out, or null when it is a row: `wrapper` stands around
 * something and has nothing of its own, `inside` is a piece of a text or of a picture.
 */
export type Folded = "wrapper" | "inside" | null;

/** What a list of the page shows of an element beside its name; read from the file alone. */
/**
 * The shape a drawn thing is, for its mark: a joined shape by how it joins, a shape by its own
 * kind (a box drawn as a page element too). Absent for anything else.
 */
export type DrawnMark =
  | "unite"
  | "subtract"
  | "intersect"
  | "exclude"
  | "rectangle"
  | "ellipse"
  | "polygon"
  | "star"
  | "path";

export interface Layer {
  readonly kind: LayerKind;
  readonly drawn?: DrawnMark;
  /** Placed by itself (`absolute`, `fixed`), out of its parent's flow. */
  readonly absolute: boolean;
  /** Not drawn on a screen this wide by the file's own classes. */
  readonly undrawn: boolean;
  readonly folded: Folded;
}

export interface ScreenNode {
  readonly id: NodeId;
  /** Lower case. A part's instance is its own tag: `x-button`. */
  readonly tag: string;
  readonly parent: NodeId | null;
  readonly children: ReadonlyArray<NodeId>;
  readonly attributes: ReadonlyMap<string, string>;
  /** Its words when it holds only text; null when it holds elements or nothing. */
  readonly text: string | null;
  /**
   * Whether a person can type in it: it holds only words, `<br>` and inline elements (`em`, `a`,
   * `span`…), at any depth, and is no component's instance. Its words are then a `words` edit's.
   */
  readonly typable: boolean;
  /**
   * It holds words with things among them that are no words (an icon before a button's words, a
   * picture, a component): the words are written, the things stay as written.
   */
  readonly mixed?: true;
  /**
   * It holds nothing but words, marks, line breaks and things, no box (a menu of links, a button
   * with only its icon yet): words a step writes into it are its words (`writesWords`), whatever
   * the canvas offers there.
   */
  readonly line?: true;
  /** What every surface calls it (`naming.ts`): the name it was given, its words, or what it is. */
  readonly label: string;
  readonly layer: Layer;
  readonly range: TextRange;
  readonly startTag: TextRange;
  /** Absent for a void element and one whose end the file leaves out. */
  readonly endTag: TextRange | null;
}

export interface ScreenTree {
  readonly head: ScreenHead;
  /** The `<body>`; a file without one reads as if its content stood in it. */
  readonly body: NodeId;
  readonly nodes: ReadonlyMap<NodeId, ScreenNode>;
}

/** One change to one screen. Applied to the file's text, it changes only the bytes it must. */
export type ScreenEdit =
  /** CSS property names (`padding-left`); null takes the property away. */
  | {
      readonly kind: "style";
      readonly nodes: ReadonlyArray<NodeId>;
      readonly set: Readonly<Record<string, string | null>>;
      /**
       * Written for one variant of a component only (`data-[variant=ghost]:`, or `in-data-…:` on
       * an element inside the one that carries the prop); every variant when absent.
       */
      readonly when?: { readonly prop: string; readonly value: string };
    }
  /**
   * What a person typed in a typable element: its inline elements that stay are written with
   * their own tags, untouched; one left out goes; only the words are written anew.
   */
  | {
      readonly kind: "words";
      readonly node: NodeId;
      readonly runs: ReadonlyArray<WordRun>;
      /**
       * Elements the runs name that are not there yet, each by its start tag (`<strong>`): a look
       * put on part of the words (`markWords`). They hold only words.
       */
      readonly made?: Readonly<Record<NodeId, string>>;
    }
  | {
      readonly kind: "attribute";
      readonly nodes: ReadonlyArray<NodeId>;
      readonly name: string;
      readonly value: string | null;
    }
  | {
      readonly kind: "insert";
      readonly parent: NodeId;
      readonly index: number;
      readonly html: string;
    }
  | { readonly kind: "remove"; readonly nodes: ReadonlyArray<NodeId> }
  | {
      readonly kind: "move";
      readonly nodes: ReadonlyArray<NodeId>;
      readonly parent: NodeId;
      /**
       * A gap among the parent's children as they stand before the move, as an insertion line
       * shows it: in A B C D, A to 2 gives B A C D, B to 2 changes nothing, A to 4 gives B C D A.
       */
      readonly index: number;
    }
  | { readonly kind: "duplicate"; readonly nodes: ReadonlyArray<NodeId> }
  /** Puts siblings in one new container: Frame selection, Add flex layout. */
  | {
      readonly kind: "wrap";
      readonly nodes: ReadonlyArray<NodeId>;
      readonly style: Readonly<Record<string, string>>;
    }
  | { readonly kind: "unwrap"; readonly node: NodeId }
  | {
      readonly kind: "head";
      readonly title?: string;
      readonly width?: number;
      readonly height?: number | null;
    };

/**
 * A piece of what a typable element holds: words, a line break, or an inline element that stood
 * inside it (a `<br>` that stood there included) with what it holds now.
 */
export type WordRun =
  | string
  | { readonly break: true }
  | {
      readonly node: NodeId;
      readonly runs: ReadonlyArray<WordRun>;
      /**
       * A thing that stood among the words and is no words (an icon, a picture, a component): it
       * stays as written, whatever `runs` says.
       */
      readonly kept?: true;
    };

export interface AppliedEdit {
  readonly text: string;
  /** What stands selected after it, named in the new text: names of that very text alone. */
  readonly selection: ReadonlyArray<NodeId>;
  /**
   * The design ids of what stands selected after it, in its order: what it made or chose is handed
   * on by them, never by its place, which in a page another person's step came into since names
   * the element beside it. None where the edit's text has no ids.
   */
  readonly ids?: ReadonlyArray<string>;
  /**
   * The new text as the edit read it to find what it chose, read as its page was (`reading`):
   * handed on, so the one edit reads it once. Held by nobody past the edit.
   */
  readonly source?: ScreenSource;
}

/** A component of the design: `parts/button.html`, used as `<x-button>`. */
export interface DesignPart {
  /** `button`; its tag is `x-button`. */
  readonly name: string;
  readonly file: string;
  readonly props: ReadonlyArray<PartProp>;
  /** Named slots, and `""` for the default one. */
  readonly slots: ReadonlyArray<string>;
}

export interface PartProp {
  readonly name: string;
  /** Its choices (a variant); null for free text. The first is the default. */
  readonly choices: ReadonlyArray<string> | null;
  readonly fallback: string;
}

/** A word is a quoted string (`"Sale"`); a switch is on or off, written 1 or 0. */
export type TokenKind = "color" | "length" | "font" | "number" | "word" | "switch" | "other";

/** A CSS variable of `theme.css`, with its value in each theme that sets it. */
export interface DesignToken {
  /** With its dashes: `--color-brand`. */
  readonly name: string;
  readonly kind: TokenKind;
  readonly value: string;
  readonly themes: Readonly<Record<string, string>>;
}

/**
 * The files of the app a conversation's turn wrote, once it ended, by the workspace's own paths
 * (`appdev/src/app.css`): what a design linked to them reads again.
 */
export interface DesignAppWrites {
  readonly run: string;
  readonly files: ReadonlyArray<string>;
}

/**
 * Whether a turn wrote the app's file `file` (from the workspace root): the same path, or one a
 * call named from inside the file's service folder (`src/app.css` for `appdev/src/app.css`).
 */
export const wroteAppFile = (writes: DesignAppWrites | null, file: string): boolean =>
  writes?.files.some((each) => each === file || file.endsWith(`/${each}`)) ?? false;
