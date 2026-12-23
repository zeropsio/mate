/**
 * A design played as a prototype: its screens are real pages, so they scroll, hover, press and take
 * words by themselves; what a press does beyond its own page the files say, in plain HTML the Mate
 * writes and a built page keeps:
 *
 * - `<a href="checkout.html">`, or `data-go="checkout.html"` on any element: goes to that screen;
 * - `data-go="back"`: back to the screen before;
 * - `data-open="menu.html"`: opens that screen over this one (a menu, a dialog);
 * - `data-close`: closes the screen standing over the others;
 * - `data-motion="slide | fade | up | none"`: how the next screen comes in; none by default.
 *
 * A screen is named by its file, relative to the design (`./checkout.html`, `checkout` too). An
 * address of anything else (another site, `#top`, `mailto:`) is no press of the prototype.
 */
import type { NodeId, ScreenEdit, ScreenTree } from "../model.ts";

export const PLAY_MOTIONS = ["none", "slide", "fade", "up"] as const;
export type PlayMotion = (typeof PLAY_MOTIONS)[number];

/** What a press does in the prototype. */
export type PlayPress =
  | { readonly kind: "go"; readonly screen: string; readonly motion: PlayMotion }
  | { readonly kind: "open"; readonly screen: string; readonly motion: PlayMotion }
  | { readonly kind: "back"; readonly motion: PlayMotion }
  | { readonly kind: "close"; readonly motion: PlayMotion };

/** The design's screen an address names, or null for anything else. */
export function screenOf(address: string, screens: ReadonlyArray<string>): string | null {
  const plain = address.trim().split(/[?#]/u)[0]!.replace(/^\.\//u, "");
  if (plain === "") return null;
  const decoded = (() => {
    try {
      return decodeURIComponent(plain);
    } catch {
      return plain;
    }
  })();
  if (screens.includes(decoded)) return decoded;
  const named = `${decoded}.html`;
  return screens.includes(named) ? named : null;
}

const motionOf = (value: string | undefined): PlayMotion =>
  PLAY_MOTIONS.find((motion) => motion === value?.trim().toLowerCase()) ?? "none";

/**
 * What a press on an element does, by its own attributes; null when it does nothing beyond its
 * page. `data-close` wins over a way to another screen, `data-open` over `data-go`, which wins over
 * an `href`.
 */
export function pressOf(
  tag: string,
  attributes: ReadonlyMap<string, string>,
  screens: ReadonlyArray<string>,
): PlayPress | null {
  const motion = motionOf(attributes.get("data-motion"));
  if (attributes.has("data-close")) return { kind: "close", motion };
  const opened = attributes.get("data-open");
  if (opened !== undefined) {
    const screen = screenOf(opened, screens);
    return screen === null ? null : { kind: "open", screen, motion };
  }
  const address = attributes.get("data-go") ?? (tag === "a" ? attributes.get("href") : undefined);
  if (address === undefined) return null;
  if (address.trim().toLowerCase() === "back") return { kind: "back", motion };
  const screen = screenOf(address, screens);
  return screen === null ? null : { kind: "go", screen, motion };
}

/** A screen's elements that lead somewhere, in reading order: the canvas draws each as a line. */
export function pressesOf(
  tree: ScreenTree,
  screens: ReadonlyArray<string>,
): ReadonlyArray<{ readonly node: NodeId; readonly press: PlayPress }> {
  const out: Array<{ node: NodeId; press: PlayPress }> = [];
  for (const node of tree.nodes.values()) {
    const press = pressOf(node.tag, node.attributes, screens);
    if (press !== null) out.push({ node: node.id, press });
  }
  return out;
}

/** The attributes that say what a press does, beside a link's `href`. */
export const PRESS_ATTRIBUTES = ["data-go", "data-open", "data-close", "data-motion"] as const;

/**
 * The edits that make a press do `press` (null: nothing): a link keeps its `href` as the way, any
 * other element takes `data-go`; every attribute of the old press that the new one does not use
 * goes, and no motion is written for none.
 */
export function pressEdits(
  node: {
    readonly id: NodeId;
    readonly tag: string;
    readonly attributes: ReadonlyMap<string, string>;
  },
  press: PlayPress | null,
): ReadonlyArray<ScreenEdit> {
  const wanted = new Map<string, string | null>();
  for (const name of PRESS_ATTRIBUTES) wanted.set(name, null);
  const isLink = node.tag === "a";
  if (press !== null) {
    if (press.motion !== "none") wanted.set("data-motion", press.motion);
    if (press.kind === "close") wanted.set("data-close", "");
    else if (press.kind === "open") wanted.set("data-open", press.screen);
    else {
      const address = press.kind === "back" ? "back" : press.screen;
      if (isLink && press.kind === "go") wanted.set("href", address);
      else wanted.set("data-go", address);
    }
  }
  // A link that no longer goes to a screen keeps an href only when it named something else.
  if (isLink && !wanted.has("href") && node.attributes.has("href")) {
    const before = node.attributes.get("href")!;
    if (!/^[a-z][a-z\d+.-]*:|^#|^\//iu.test(before.trim())) wanted.set("href", null);
  }
  const edits: ScreenEdit[] = [];
  for (const [name, value] of wanted) {
    const now = node.attributes.get(name);
    if (value === null ? now === undefined : now === value) continue;
    edits.push({ kind: "attribute", nodes: [node.id], name, value });
  }
  return edits;
}

/** A screen in a prototype's way, with the motion it came in by. */
export interface PlayedScreen {
  readonly screen: string;
  readonly motion: PlayMotion;
}

/** Where a prototype stands: the screens gone through, the ones open over the last. */
export interface PlayState {
  readonly path: ReadonlyArray<PlayedScreen>;
  readonly over: ReadonlyArray<PlayedScreen>;
  /** How the last step moved: the motion it came in by, played backwards when it went back. */
  readonly motion: PlayMotion;
  readonly back: boolean;
}

export const startPlay = (screen: string): PlayState => ({
  path: [{ screen, motion: "none" }],
  over: [],
  motion: "none",
  back: false,
});

/** The screen shown under any open over it. */
export const playedScreen = (state: PlayState): string => state.path.at(-1)!.screen;

/**
 * The next state after a press. Going on from a screen open over others closes them first; back
 * closes the screen standing over the others, else returns, and stays on the first one. A step back
 * moves as the step it takes back came in, the other way.
 */
export function playStep(state: PlayState, press: PlayPress): PlayState {
  switch (press.kind) {
    case "go":
      return {
        path: [...state.path, { screen: press.screen, motion: press.motion }],
        over: [],
        motion: press.motion,
        back: false,
      };
    case "open":
      return {
        ...state,
        over: [...state.over, { screen: press.screen, motion: press.motion }],
        motion: press.motion,
        back: false,
      };
    case "close":
    case "back": {
      const closing = state.over.at(-1);
      if (closing)
        return { ...state, over: state.over.slice(0, -1), motion: closing.motion, back: true };
      if (press.kind === "close" || state.path.length <= 1) return state;
      return {
        path: state.path.slice(0, -1),
        over: [],
        motion: state.path.at(-1)!.motion,
        back: true,
      };
    }
  }
}
