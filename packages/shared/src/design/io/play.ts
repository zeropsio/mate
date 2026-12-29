/**
 * A design played as a prototype: its screens are real pages, so they scroll, hover, press and take
 * words by themselves; what a press does beyond its own page the files say, in plain HTML the Mate
 * writes and a built page keeps:
 *
 * - `<a href="checkout.html">`, or `data-go="checkout.html"` on any element: goes to that screen;
 * - `data-go="back"`: back to the screen before;
 * - `data-open="menu.html"`: opens that screen over this one (a menu, a dialog), in the middle,
 *   or where `data-place` says: `left` or `right` as a sheet the screen's height, `top` or
 *   `bottom` as one its width, `by` beside the pressed element as a popover, undimmed; a press
 *   outside closes it unless `data-keep` is on the press, and Escape always does;
 * - `data-close`: closes the screen standing over the others;
 * - `data-on`: what starts it, a press by default: the pointer on it, a delay, a key (`starts.ts`);
 * - `data-motion`: how the next screen comes in: `slide` from the right, `slide-right` from the
 *   left, `up` from below, `down` from above, `fade`, or `smart`: what both screens hold under one
 *   name moves from its place on the one to its place on the other; at once by default, and at
 *   once wherever less motion is asked for.
 *
 * Every way a design plays (Play, its folder, a public link, its React) moves by the browser's own
 * view transitions and by the same rule: an element that moves is marked with its name
 * (`MOVE_ATTRIBUTE`, `withMoves`), and how each motion looks is one stylesheet (`MOTION_CSS`) read
 * off two attributes of the page's root while the transition runs.
 *
 * A screen is named by its file, relative to the design (`./checkout.html`, `checkout` too). An
 * address of anything else (another site, `#top`, `mailto:`) is no press of the prototype.
 */
import type { Box, NodeId, ScreenEdit, ScreenTree } from "../model.ts";
import { CONDITION_ATTRIBUTES, type PlayMemory } from "./conditions.ts";
import { START_ATTRIBUTE } from "./starts.ts";

export const PLAY_MOTIONS = [
  "none",
  "fade",
  "slide",
  "slide-right",
  "up",
  "down",
  "smart",
] as const;
export type PlayMotion = (typeof PLAY_MOTIONS)[number];

/** Where a screen opened over another stands. */
export const OVER_PLACES = ["center", "left", "right", "top", "bottom", "by"] as const;
export type OverPlace = (typeof OVER_PLACES)[number];

/** What a press does in the prototype. */
export type PlayPress =
  | { readonly kind: "go"; readonly screen: string; readonly motion: PlayMotion }
  | {
      readonly kind: "open";
      readonly screen: string;
      readonly motion: PlayMotion;
      readonly place: OverPlace;
      /** A press outside does not close it: its own `data-close` and Escape do. */
      readonly keep: boolean;
    }
  | { readonly kind: "back"; readonly motion: PlayMotion }
  | { readonly kind: "close"; readonly motion: PlayMotion };

/**
 * The page a way leads to, of those `has` holds, or null for anything else: the one it names,
 * past `./`, with what it says of a place or a query on that page (`#total`, `?x=1`) left aside,
 * read unescaped (`my%20cart.html`), and named without `.html` too. The one reading of a way:
 * Play, the folder's and the link's pages (as its text, `pageOf.toString()`), the HTML pages and
 * what goes along with a way ask it.
 */
export function pageOf(address: string, has: (page: string) => boolean): string | null {
  const plain = address.trim().split(/[?#]/u)[0]!.replace(/^\.\//u, "");
  if (plain === "") return null;
  let decoded = plain;
  try {
    decoded = decodeURIComponent(plain);
  } catch {
    // Written escaped wrongly: read as it stands.
  }
  if (has(decoded)) return decoded;
  return has(`${decoded}.html`) ? `${decoded}.html` : null;
}

/**
 * What a person may write as a link on words, the one rule of it: a page of the design by its
 * name or its file (kept as its file, as every way to a screen is), a mail address (`mailto:`,
 * written or not), or a web address (`https://` put before a bare one). Anything else, a script's
 * address above all, is refused in words; nothing is guessed.
 */
export function linkAddress(
  written: string,
  pages: ReadonlyArray<{ readonly file: string; readonly name: string }>,
): { readonly href: string } | { readonly refused: string } {
  const said = written.trim();
  if (said === "") return { refused: "Write an address, a mail address or a page's name." };
  const named = pages.find((page) => page.name.trim().toLowerCase() === said.toLowerCase());
  if (named !== undefined) return { href: named.file };
  const page = pageOf(said, (file) => pages.some((one) => one.file === file));
  if (page !== null) return { href: page };
  const mail = /^(?:mailto:)?([^\s@/:?#]+@[^\s@/:?#]+\.[a-z]{2,})$/iu.exec(said)?.[1];
  if (mail !== undefined) return { href: `mailto:${mail}` };
  const web = /^https?:\/\//iu.test(said)
    ? said
    : /^[a-z\d-]+(?:\.[a-z\d-]+)*\.[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/iu.test(said)
      ? `https://${said}`
      : null;
  try {
    const url = web === null || /\s/u.test(web) ? null : new URL(web);
    if (url !== null && /^https?:$/u.test(url.protocol) && url.hostname.includes("."))
      return { href: web! };
  } catch {
    // No address a browser reads: refused below.
  }
  return { refused: "That is no web address, mail address or page of this design." };
}

/** The design's screen an address names, or null for anything else (`pageOf`). */
export const screenOf = (address: string, screens: ReadonlyArray<string>): string | null =>
  pageOf(address, (page) => screens.includes(page));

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
    const said = attributes.get("data-place")?.trim().toLowerCase();
    const place = OVER_PLACES.find((each) => each === said) ?? "center";
    return screen === null
      ? null
      : { kind: "open", screen, motion, place, keep: attributes.has("data-keep") };
  }
  const address = attributes.get("data-go") ?? (tag === "a" ? attributes.get("href") : undefined);
  if (address === undefined) return null;
  if (address.trim().toLowerCase() === "back") return { kind: "back", motion };
  const screen = screenOf(address, screens);
  return screen === null ? null : { kind: "go", screen, motion };
}

/**
 * The way a press names to a screen the design no longer has (`data-open`, `data-go`, a link's
 * own `href` to no other site), as it is written; null where it names one it has, or none.
 */
export function goneWayOf(
  tag: string,
  attributes: ReadonlyMap<string, string>,
  screens: ReadonlyArray<string>,
): { readonly written: string; readonly over: boolean } | null {
  if (attributes.has("data-close")) return null;
  const opened = attributes.get("data-open")?.trim();
  if (opened) return screenOf(opened, screens) === null ? { written: opened, over: true } : null;
  const go = attributes.get("data-go")?.trim();
  const href = tag === "a" ? attributes.get("href")?.trim() : undefined;
  const written = go || (href && !/^[a-z][a-z\d+.-]*:|^#|^\//iu.test(href) ? href : undefined);
  if (!written || written.toLowerCase() === "back") return null;
  return screenOf(written, screens) === null ? { written, over: false } : null;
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
export const PRESS_ATTRIBUTES = [
  "data-go",
  "data-open",
  "data-close",
  "data-motion",
  "data-place",
  "data-keep",
] as const;

/**
 * The edits that make a press do `press` (null: nothing): a link keeps its `href` as the way, any
 * other element takes `data-go`; every attribute of the old press that the new one does not use
 * goes, and no motion is written for none. A press taken away takes its condition and its start
 * with it (`conditions.ts`, `starts.ts`): on an element that is no press, a condition says when it
 * shows.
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
  if (press === null)
    for (const name of [...CONDITION_ATTRIBUTES, START_ATTRIBUTE]) wanted.set(name, null);
  // An otherwise opened over (`data-else-open`) stands where the element says, whatever it does.
  if (press !== null && press.kind !== "open" && node.attributes.has("data-else-open")) {
    wanted.delete("data-place");
    wanted.delete("data-keep");
  }
  const isLink = node.tag === "a";
  if (press !== null) {
    if (press.motion !== "none") wanted.set("data-motion", press.motion);
    if (press.kind === "close") wanted.set("data-close", "");
    else if (press.kind === "open") {
      wanted.set("data-open", press.screen);
      if (press.place !== "center") {
        wanted.set("data-place", press.place);
        // A screen at a place comes in from it: a motion of its own is never written.
        wanted.set("data-motion", null);
      }
      if (press.keep) wanted.set("data-keep", "");
    } else {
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
  /** How far its page stood scrolled when the play went on from it: going back finds it there. */
  readonly scroll?: number;
}

/** A screen open over the others: where it stands, whether a press outside closes it. */
export interface OpenedScreen extends PlayedScreen {
  readonly place: OverPlace;
  readonly keep: boolean;
  /** Where the element that opened it stands in its page, for one that stands by it. */
  readonly by: Box | null;
  /**
   * Opened on hover, it stands while the pointer stays on its press: the pointer goes through it
   * to the page beneath (`starts.ts`).
   */
  readonly passing: boolean;
}

/**
 * How a screen opened over another comes in: one in the middle as its press says, one at a side,
 * the top or the bottom slides in from there, one by its press fades.
 */
export const overMotion = (place: OverPlace, motion: PlayMotion): PlayMotion =>
  place === "center"
    ? motion
    : ({ left: "slide-right", right: "slide", top: "down", bottom: "up", by: "fade" } as const)[
        place
      ];

/**
 * Where a screen opened by an element stands beside it, as the kit's popovers stand: under it
 * and centred on it, above it where there is no room under it and more over it, and moved along
 * to stay `edge` inside the window; `gap` and `edge` are the kit's own (`sideOffset`, Base UI's
 * collision padding). Written to stand alone: the folder runs it as it is.
 */
export function besidePress(
  anchor: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  },
  size: { readonly width: number; readonly height: number },
  room: { readonly width: number; readonly height: number },
  gap = 4,
  edge = 5,
): { readonly x: number; readonly y: number } {
  const under = anchor.y + anchor.height + gap;
  const fitsUnder = under + size.height <= room.height - edge;
  const roomOver = anchor.y - gap - edge;
  const roomUnder = room.height - edge - under;
  const y = fitsUnder || roomUnder >= roomOver ? under : anchor.y - gap - size.height;
  const clamp = (value: number, most: number) => Math.max(edge, Math.min(value, most));
  return {
    x: clamp(anchor.x + anchor.width / 2 - size.width / 2, room.width - edge - size.width),
    y: clamp(y, room.height - edge - size.height),
  };
}

/** Where a prototype stands: the screens gone through, the ones open over the last. */
export interface PlayState {
  readonly path: ReadonlyArray<PlayedScreen>;
  readonly over: ReadonlyArray<OpenedScreen>;
  /** How the last step moved: the motion it came in by, played backwards when it went back. */
  readonly motion: PlayMotion;
  readonly back: boolean;
  /** What its pages remembered (`conditions.ts`): forgotten when the play ends. */
  readonly memory: PlayMemory;
}

export const startPlay = (screen: string): PlayState => ({
  path: [{ screen, motion: "none" }],
  over: [],
  motion: "none",
  back: false,
  memory: {},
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
        memory: state.memory,
      };
    case "open":
      return {
        ...state,
        over: [
          ...state.over,
          {
            screen: press.screen,
            motion: overMotion(press.place, press.motion),
            place: press.place,
            keep: press.keep,
            by: null,
            passing: false,
          },
        ],
        motion: overMotion(press.place, press.motion),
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
        memory: state.memory,
      };
    }
  }
}

/**
 * On an element that moves when the next screen comes in `smart`: its name as the browser's
 * `view-transition-name` takes it. An element of the same name on the next screen is where it
 * goes; one written by the Mate stands as written.
 */
export const MOVE_ATTRIBUTE = "data-move";

/** The longest a moving element's name is in the page. */
const MOVE_NAME_LENGTH = 48;

/**
 * Each element of a screen that may move to the next, by its name in the page: an element's name
 * as every surface says it (`label`: given, its component, its words, what it is), where no other
 * element of the screen has it, and where the Mate wrote none (`MOVE_ATTRIBUTE`). Two names that
 * read the same in the page are no name. The screen's body never moves: it is the screen.
 */
export function moveNames(tree: ScreenTree): ReadonlyMap<NodeId, string> {
  const byName = new Map<string, NodeId[]>();
  for (const node of tree.nodes.values()) {
    if (node.id === tree.body || node.attributes.has(MOVE_ATTRIBUTE)) continue;
    const name = node.label
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, MOVE_NAME_LENGTH);
    if (name === "") continue;
    const ident = `m-${name}`;
    byName.set(ident, [...(byName.get(ident) ?? []), node.id]);
  }
  const out = new Map<NodeId, string>();
  for (const [name, nodes] of byName) if (nodes.length === 1) out.set(nodes[0]!, name);
  return out;
}

/**
 * The screen's file with each element that may move marked by its name (`moveNames`), the rest
 * as written: what Play, the folder and React draw from.
 */
export function withMoves(text: string, tree: ScreenTree): string {
  const marks = [...moveNames(tree)]
    .map(([node, name]) => {
      const start = tree.nodes.get(node)!.startTag;
      // Before the start tag's end, and before the slash of a tag that closes itself.
      const end = text[start[1] - 2] === "/" ? start[1] - 2 : start[1] - 1;
      return { at: end, mark: ` ${MOVE_ATTRIBUTE}="${name}"` };
    })
    .sort((a, b) => b.at - a.at);
  let out = text;
  for (const { at, mark } of marks) out = out.slice(0, at) + mark + out.slice(at);
  return out;
}

/** The page's root holds the motion under way by these, while its transition runs. */
export const MOTION_ROOT = { motion: "data-design-motion", back: "data-design-back" } as const;

/** How long a screen takes to come in, and how. */
export const MOTION_MS = 260;
export const MOTION_EASE = "cubic-bezier(0.2, 0, 0, 1)";

/** Where a screen that slides comes in from: it goes back out the same way. */
export const SLIDE_FROM = {
  slide: "translateX(100%)",
  "slide-right": "translateX(-100%)",
  up: "translateY(100%)",
  down: "translateY(-100%)",
} as const satisfies Readonly<Record<Exclude<PlayMotion, "none" | "fade" | "smart">, string>>;

/**
 * How each motion looks, as the browser's view transitions draw it, for every page that plays:
 * a sliding screen comes in over the one it replaces, and going back the one above leaves the way
 * it came over the one beneath; fade crosses the two; smart crosses them too, while what both
 * hold under one name moves from its place to its new one. A page's own transitions (none of
 * this root's attributes) are left as they are.
 */
export const MOTION_CSS = [
  `html[${MOTION_ROOT.motion}]::view-transition-group(*),html[${MOTION_ROOT.motion}]::view-transition-old(*),html[${MOTION_ROOT.motion}]::view-transition-new(*){animation-duration:${String(MOTION_MS)}ms;animation-timing-function:${MOTION_EASE}}`,
  ...Object.entries(SLIDE_FROM).flatMap(([motion, from]) => {
    const on = `html[${MOTION_ROOT.motion}="${motion}"]`;
    return [
      `@keyframes design-${motion}{from{transform:${from}}}`,
      `${on}::view-transition-old(root),${on}::view-transition-new(root){mix-blend-mode:normal}`,
      `${on}:not([${MOTION_ROOT.back}])::view-transition-old(root){animation:none}`,
      `${on}:not([${MOTION_ROOT.back}])::view-transition-new(root){animation-name:design-${motion}}`,
      `${on}[${MOTION_ROOT.back}]::view-transition-new(root){animation:none}`,
      `${on}[${MOTION_ROOT.back}]::view-transition-old(root){z-index:1;animation-name:design-${motion};animation-direction:reverse;animation-fill-mode:forwards}`,
    ];
  }),
].join("\n");
