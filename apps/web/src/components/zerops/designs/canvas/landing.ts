/**
 * Where something new lands on a page, carried from outside (a component, a file, copied markup)
 * or drawn there (a shape, a frame, a text): asked of the page's frame, and always answered for a
 * point on a page (`landingAt`).
 */
import type { Box, NodeId, Point, ScreenTree } from "@t3tools/shared/design/model";

import { screenBox, type DesignSessionStore } from "../designSession";
import { followAcross } from "../ownSteps";
import { contains, dropAmong, isLocked } from "./geometry";
import type { IncomingPlace } from "./incoming";

/** Elements that hold others, where a drawn shape goes in. */
export const CONTAINERS = new Set([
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

/** A parent a dragged element may land in, as its frame measured it. */
export interface DropTarget {
  readonly screen: string;
  readonly parent: NodeId;
  readonly box: Box;
  readonly axis: "row" | "column";
  /** Its children that stay, with their index among all of them. */
  readonly children: ReadonlyArray<{ readonly index: number; readonly box: Box }>;
  /** False where the engine refuses it (HTML would undo it): no drop there. */
  readonly fits: boolean;
  /** Its screen's tree as measured: the drop's node ids name this text. */
  readonly tree: ScreenTree;
}

/**
 * Whether an element takes in what is drawn or dropped on it: a page, a section, a frame, or
 * anything that already holds elements. Never words, and never a drawn shape: an empty box that
 * lays nothing out is a rectangle or an ellipse, and what is drawn on it stands beside it, above.
 */
export const takesIn = (tree: ScreenTree, id: NodeId): boolean => {
  const node = tree.nodes.get(id);
  if (!node || !CONTAINERS.has(node.tag) || isLocked(tree, id)) return false;
  if (node.children.length > 0) return !node.typable;
  if ((node.text ?? "").trim() !== "") return false;
  return (
    node.tag !== "div" ||
    /(?:^|\s)(?:inline-)?(?:flex|grid)(?:\s|$)/u.test(node.attributes.get("class") ?? "")
  );
};

/**
 * Elements that stand only in a parent of a kind, as HTML has it: anywhere else a browser drops
 * them or builds them anew (an item in an item, a row outside a table).
 */
const ONLY_IN: Readonly<Record<string, ReadonlySet<string>>> = {
  li: new Set(["ol", "ul", "menu"]),
  dt: new Set(["dl", "div"]),
  dd: new Set(["dl", "div"]),
  tr: new Set(["table", "thead", "tbody", "tfoot"]),
  td: new Set(["tr"]),
  th: new Set(["tr"]),
  thead: new Set(["table"]),
  tbody: new Set(["table"]),
  tfoot: new Set(["table"]),
  caption: new Set(["table"]),
  colgroup: new Set(["table"]),
  col: new Set(["colgroup"]),
  option: new Set(["select", "datalist", "optgroup"]),
  optgroup: new Set(["select"]),
  source: new Set(["picture", "video", "audio"]),
  track: new Set(["video", "audio"]),
  figcaption: new Set(["figure"]),
  summary: new Set(["details"]),
  legend: new Set(["fieldset"]),
};

/** The tags of a markup's outermost elements, in order. */
const rootTagsOf = (html: string): ReadonlyArray<string> => {
  const tags: string[] = [];
  let depth = 0;
  for (const [, close, tag, end] of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)\b[^>]*?(\/?)>/gu)) {
    const name = tag!.toLowerCase();
    if (close) depth -= 1;
    else {
      if (depth === 0) tags.push(name);
      if (!end && !VOID_TAGS.has(name)) depth += 1;
    }
  }
  return tags;
};
const VOID_TAGS: ReadonlySet<string> = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

/** Whether every outermost element of `html` may stand inside a `parent` element. */
export const standsIn = (parent: string, html: string): boolean =>
  rootTagsOf(html).every((tag) => ONLY_IN[tag]?.has(parent) ?? true);

/** A parent as something carried from outside lands in it. */
export interface LandingTarget extends DropTarget {
  /** Whether it lays its children out (a row, a column, a grid): else they stand where put. */
  readonly flows: boolean;
  /** Its own `position`: `static` is nothing a placed child stands against. */
  readonly position: string;
}

/**
 * Whether a box lays out what comes into it: a flex or a grid layout, or a plain box whose things
 * stand in its flow one after another (two or more). One that holds at most one thing in its flow
 * (a picture filling it) and the rest standing free lays nothing out: what comes stands free where
 * it is let go. One rule for what is drawn, pulled and pasted.
 */
export const laysOut = (flows: boolean, inFlow: number): boolean => flows || inFlow >= 2;

/** A `position` that takes an element out of its parent's layout. */
const FREE_POSITION = /^(?:absolute|fixed)$/u;

/**
 * What lands. A drawn shape, like anything, takes its place in a layout; `floating` is one
 * drawn with ⌘ held, which lies where it was drawn, on top, in no flow.
 */
export type LandingKind = "component" | "files" | "words" | "shape" | "floating";
export interface Landing extends IncomingPlace {
  readonly line: Box | null;
  readonly outline: Box | null;
  readonly place?: string;
  readonly replaces?: NodeId;
}

/**
 * The landings of one canvas, with the place last asked and the parents described kept for it.
 * A component's empty place takes a component; a picture takes a photo in its place; a container
 * that lays its children out takes it in the gap under the pointer, as a moved element's drop; any
 * other container takes a file or markup at the point itself, as a shape drawn there, and a
 * component among its children. Only what takes things in is such a container (`takesIn`): a
 * drawn shape never is.
 */
export function pageLandings(store: DesignSessionStore) {
  const s = () => store.getState();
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
  /** Each tree read here with the ids its file named its elements by then (`followAcross`). */
  const idsOfTree = new WeakMap<ScreenTree, ReadonlyArray<string> | undefined>();
  const treeOf = (file: string): ScreenTree | null => {
    const tree = s().tree(file);
    if (tree !== null) idsOfTree.set(tree, s().files.get(file)?.ids);
    return tree;
  };
  /** Elements of a tree read here, found in another by their ids (`followAcross`). */
  const followTrees = (was: ScreenTree, now: ScreenTree, nodes: ReadonlyArray<NodeId>) =>
    followAcross(
      { tree: was, ids: idsOfTree.get(was) },
      { tree: now, ids: idsOfTree.get(now) },
      nodes,
    );
  /** Each parent described, by page and parent: kept while one hand is held or drawn. */
  const componentPlaces = new Map<string, Promise<LandingTarget | null>>();
  /** A page's whole frame, in its own pixels. */
  const pageOutline = (screen: string): Box | null => {
    const box = screenBox(s(), screen);
    return box === null ? null : { x: 0, y: 0, width: box.width, height: box.height };
  };
  /**
   * The last place asked, with the page it was asked on: a box drawn is asked where it is
   * pressed, while the hand still draws, and stands the moment it is let go. Asked again only
   * where the page changed meanwhile and the place cannot be followed onto it by ids.
   */
  let asked: {
    readonly key: string;
    readonly tree: ScreenTree | null;
    readonly landing: Promise<Landing | null>;
  } | null = null;
  /**
   * Where a thing let go at a point on a page lands, always: as its page says (`askLanding`), the
   * place asked as the hand pressed followed onto the page as it is now; asked once more where
   * that answer is empty or cannot be followed; past that, free where it was let go, in the
   * page's body. Null only off every page, or on one whose text is not read yet.
   */
  const landingAt = async (world: Point, carried: LandingKind): Promise<Landing | null> => {
    const file = screenAt(world)?.file;
    if (file === undefined) return null;
    const key = `${file}\u0000${Math.round(world.x)}\u0000${Math.round(world.y)}\u0000${carried}`;
    const was = asked?.key === key ? asked : null;
    const askNow = () => {
      const landing = askLanding(world, carried);
      asked = { key, tree: treeOf(file), landing };
      return landing;
    };
    /** The place asked as the hand pressed, on the page as it is now: by its parent's id. */
    const followed = async (pressed: NonNullable<typeof asked>) => {
      const before = await pressed.landing;
      const now = treeOf(file);
      if (before === null || pressed.tree === null || now === null) return null;
      if (pressed.tree === now) return before;
      const parent = followTrees(pressed.tree, now, [before.parent]).get(before.parent);
      return before.free !== undefined && parent !== undefined
        ? { ...before, parent, index: now.nodes.get(parent)?.children.length ?? 0 }
        : null;
    };
    const first = was === null ? await askNow() : await followed(was);
    // Empty, or not to be followed onto the page as it is now: asked once more, of that page.
    const found = first ?? (await askNow());
    // A page's answer may be for its page before a change, naming a parent it holds no more.
    const stands = found !== null && treeOf(file)?.nodes.has(found.parent) === true;
    return stands ? found : freeLanding(world, carried);
  };
  /** Free where it was let go, in the page's body: what needs no frame, only the page's text. */
  const freeLanding = (world: Point, carried: LandingKind): Landing | null => {
    const at = screenAt(world);
    const tree = at ? treeOf(at.file) : null;
    if (!at || !tree) return null;
    const { x, y } = inScreen(at.file, world);
    return {
      screen: at.file,
      parent: tree.body,
      index: tree.nodes.get(tree.body)?.children.length ?? 0,
      line: null,
      outline: carried === "shape" ? null : pageOutline(at.file),
      free: { x, y, anchor: false },
    };
  };
  const askLanding = async (world: Point, carried: LandingKind): Promise<Landing | null> => {
    const at = screenAt(world);
    const port = at ? await s().wake(at.file) : null;
    const tree = at ? treeOf(at.file) : null;
    if (!at || !port || !tree) return null;
    const point = inScreen(at.file, world);
    const chain = await port.hit(point);
    if (chain === null) return null;
    const spot = chain.at(-1);
    // Over a component's empty place: the drop goes into its instance, in that place.
    if (carried === "component" && spot?.place !== undefined) {
      return {
        screen: at.file,
        parent: spot.node,
        index: tree.nodes.get(spot.node)?.children.length ?? 0,
        line: null,
        outline: spot.box,
        place: spot.place,
      };
    }
    // A file held over a picture means that picture: it is replaced, never joined.
    const under = spot ? tree.nodes.get(spot.node) : undefined;
    if (carried === "files" && spot && under?.tag === "img" && !isLocked(tree, spot.node)) {
      const parent = under.parent ?? tree.body;
      return {
        screen: at.file,
        parent,
        index: tree.nodes.get(parent)?.children.indexOf(spot.node) ?? 0,
        line: null,
        outline: spot.box,
        replaces: spot.node,
      };
    }
    const parent = chain.toReversed().find((entry) => takesIn(tree, entry.node))?.node ?? tree.body;
    const key = `${at.file}\u0000${parent}`;
    let found = componentPlaces.get(key);
    if (!found) {
      found = describeParent(at.file, parent);
      componentPlaces.set(key, found);
    }
    const target = await found;
    // An empty answer is asked again next time, never kept.
    if (!target) {
      if (componentPlaces.get(key) === found) componentPlaces.delete(key);
      return null;
    }
    // A box that lays nothing out (`laysOut`): what comes stands free where it is let go, never at
    // the page's top over the whole width.
    if (carried === "floating" || !laysOut(target.flows, target.children.length)) {
      const own = parent === tree.body;
      return {
        screen: target.screen,
        parent: target.parent,
        index: tree.nodes.get(parent)?.children.length ?? 0,
        line: null,
        // A page's own ground is as tall as what it holds: it says nothing of where this goes,
        // and a shape drawn there shows none; a file or words held over it light the page up.
        outline: own ? (carried === "shape" ? null : pageOutline(target.screen)) : target.box,
        free: {
          x: point.x - (own ? 0 : target.box.x),
          y: point.y - (own ? 0 : target.box.y),
          anchor: !own && target.position === "static",
        },
      };
    }
    const gap = dropAmong(target.children, target.axis, point, target.box);
    return {
      screen: target.screen,
      parent: target.parent,
      index: gap.index,
      line: gap.line,
      outline: target.box,
    };
  };

  /** A parent's box, layout and children, as a drop into it reads them. */
  const describeParent = async (screen: string, parent: NodeId): Promise<LandingTarget | null> => {
    const port = await s().wake(screen);
    const tree = treeOf(screen);
    if (!port || !tree) return null;
    const childIds = tree.nodes.get(parent)?.children ?? [];
    // The parent's whole look; of its children only where they stand and whether in its flow:
    // a box may hold thousands, each read whole a long wait.
    const [[own], looks] = await Promise.all([
      port.looks([parent]),
      childIds.length === 0 ? [] : port.looks(childIds, { brief: true }),
    ]);
    const byNode = new Map(looks.map((look) => [look.node, look]));
    if (own?.node !== parent) return null;
    const display = own.style.display ?? "";
    const direction = own.style["flex-direction"] ?? "";
    return {
      screen,
      parent,
      box: own.box,
      axis:
        (display.includes("flex") && !direction.startsWith("column")) || display.includes("grid")
          ? "row"
          : "column",
      flows: /flex|grid/u.test(display),
      position: own.position,
      // What stands free takes no gap in the layout: a gap beside it means nothing.
      children: childIds.flatMap((node, index) => {
        const look = byNode.get(node);
        return look && !FREE_POSITION.test(look.position) ? [{ index, box: look.box }] : [];
      }),
      fits: true,
      tree,
    };
  };

  return {
    screenAt,
    inScreen,
    treeOf,
    followTrees,
    landingAt,
    describeParent,
    pageOutline,
    places: componentPlaces,
  };
}
