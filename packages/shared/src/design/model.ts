/**
 * The words a design's code shares: what a screen's file reads as, and what may be done to it.
 * The file's text is the truth; everything here is read from it and written back into it.
 */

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
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Box extends Point {
  readonly width: number;
  readonly height: number;
}

/** A page of the running app shown on the canvas beside the screens. */
export interface LiveScreen extends Box {
  readonly id: string;
  /** The service it runs on and the page's path: never an address, which changes. */
  readonly service: string;
  readonly path: string;
  readonly title: string | null;
  /**
   * The screen it was built from (`home.html`): it stands to the right of that screen, which it is
   * compared with, and moves with it. Null: it stands at its own place.
   */
  readonly screen: string | null;
}

/** A person's or an agent's note, pinned to the canvas or to an element of a screen. */
export interface DesignNote extends Point {
  readonly id: string;
  readonly text: string;
  readonly by: string;
  readonly at: string;
  /** The screen it is pinned to; x and y are then inside that screen. */
  readonly screen: string | null;
  readonly done: boolean;
  /** The colour its writer picked (`amber`, `sky`…); null for the first one. */
  readonly color: string | null;
  /** A picture in it, a file of the design's `assets/`; null for none. */
  readonly picture: string | null;
  readonly replies: ReadonlyArray<{
    readonly by: string;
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
  /** Where screens stand. A screen without a place is put after the others (`placeScreens`). */
  readonly places: Readonly<Record<string, Point>>;
  /** Screens in slide order; empty: this design is no presentation. */
  readonly slides: ReadonlyArray<string>;
  readonly live: ReadonlyArray<LiveScreen>;
  readonly notes: ReadonlyArray<DesignNote>;
  /** The app's file its theme was brought in from (`app/src/app.css`): what differs is said again later. */
  readonly appTheme: string | null;
  /**
   * The design whose components and variables this one uses, by its folder's name beside this one
   * (`brand` for `design/brand/`). Read, never copied: a change there shows here.
   */
  readonly library: string | null;
  /** This design offers its components and variables to the project's other designs. */
  readonly isLibrary: boolean;
  /** Its components linked to the app's files, by the component's file: `parts/button.html`. */
  readonly links: Readonly<Record<string, DesignLink>>;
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
  | "line";

/**
 * Why a list of the page leaves an element out, or null when it is a row: `wrapper` stands around
 * something and has nothing of its own, `inside` is a piece of a text or of a picture.
 */
export type LeftOut = "wrapper" | "inside" | null;

/** What a list of the page shows of an element beside its name; read from the file alone. */
export interface Layer {
  readonly kind: LayerKind;
  /** Placed by itself (`absolute`, `fixed`), out of its parent's flow. */
  readonly absolute: boolean;
  /** Not drawn on a screen this wide by the file's own classes. */
  readonly undrawn: boolean;
  readonly leftOut: LeftOut;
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
    }
  | { readonly kind: "text"; readonly node: NodeId; readonly text: string }
  /**
   * What a person typed in a typable element: its inline elements that stay are written with
   * their own tags, untouched; one left out goes; only the words are written anew.
   */
  | { readonly kind: "words"; readonly node: NodeId; readonly runs: ReadonlyArray<WordRun> }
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
  | { readonly node: NodeId; readonly runs: ReadonlyArray<WordRun> };

export interface AppliedEdit {
  readonly text: string;
  /** What stands selected after it, named in the new text. */
  readonly selection: ReadonlyArray<NodeId>;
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
