/**
 * Every act the canvas offers, once: its name, its key and what it does to the session. The keys,
 * the command list (⌘P) and the menu under a right press all read this list, so an act is named
 * and keyed the same wherever it is found.
 */
import {
  designFileKind,
  layDesign,
  layInRow,
  nextPageName,
  pagesInOrder,
  ROW_WRAP,
  readManifest,
  startFirst,
  versionOfFile,
  withCompanions,
} from "@t3tools/shared/design/format";
import type { Box, NodeId, Point, ScreenEdit, ScreenTree } from "@t3tools/shared/design/model";
import { applyEdit, writtenValue } from "@t3tools/shared/design/edit";
import { SCREEN_GAP, THEME_FILE } from "@t3tools/shared/design/format";
import { partFileOf, partNameOf, partWords, readPart } from "@t3tools/shared/design/parts";
import { countWords, oneOrMany } from "@t3tools/shared/listWords";
import { readTokens } from "@t3tools/shared/design/tokens";
import {
  carriedIn,
  carrierOf,
  followNodes,
  holdsWords,
  nodeSource,
  readScreen,
} from "@t3tools/shared/design/tree";

import {
  chosenIn,
  NOTHING_SELECTED,
  screenBox,
  type DesignSession,
  type DesignSessionStore,
} from "../designSession";
import type { NodeLook } from "../frame/protocol";
import type { DesignAgent } from "../agent";
import type { PointedDesign } from "../pointed";
import { combineComponents, makeComponent, selectedComponents } from "../system/ComponentsPage";
import { deletedComponent, usesOf } from "../system/components.logic";
import {
  pictureActFits,
  PICTURE_SIGN_INS,
  pictureRoute,
  type PictureAct,
} from "../pictures/pictures.logic";
import {
  newPictureEdits,
  pictureTargetOf,
  type PictureTarget,
} from "@t3tools/shared/design/pictures";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";

import { ALIGN_NAMES_BY_SIDE, TEXT_ALIGN_NAMES, tokenLabel } from "../inspector/inspector.logic";
import { variableOfColour } from "../paint/eyedropper.logic";
import { makeMask, maskedOf, maskGroupOf, releaseMask } from "../paint/masks";
import {
  flattenJoin,
  joinableOf,
  joinedDragOf,
  joinedEdits,
  joinSelectedOf,
  joinShapes,
  separateJoin,
  setJoinKind,
} from "../paint/joins";
import {
  isJoinedOutline,
  JOIN_KINDS,
  JOIN_WORDS,
  joinKindOf,
  type JoinKind,
} from "@t3tools/shared/design/joined";

/** Figma's keys for joining shapes. */
const JOIN_KEYS: Readonly<Record<JoinKind, string>> = {
  unite: "⌥⇧U",
  subtract: "⌥⇧S",
  intersect: "⌥⇧I",
  exclude: "⌥⇧X",
};
import { endCrop, startCrop } from "../paint/pictureActs";
import { openPhotoEdit, photoOf } from "../pictures/PhotoEdit";
import { openVectorise } from "../pictures/Vectorise";
import { noteSpot, putNote } from "./putNote";
import { pickPictures } from "./pickPictures";
import { canPutField, FIELD_KINDS, FIELD_NAMES, putField } from "./putField";
import { takeable, takeInComponent } from "../libraries/takeIn";
import {
  openNotesAsk,
  openNotesOnCopiesAsk,
  pictureAsk,
  screensSplitAsk,
  versionsOfNextAsk,
  type PreparedAsk,
} from "../asks";
import { nextVersionFiles } from "../versions/versions.logic";
import { renameSelected, showLayers } from "../layers/layersState";
import { EXPORT_ACTS } from "../io/exportActs";
import { BRING_PAGE_ACT } from "../io/BringPage";
import { PLAY_ACTS } from "../io/playing";
import { actIn, TOOL_ACTS, ZOOM_ACTS } from "./viewActs";
import { layoutGuidesShown, rulersShown } from "./aids/aidsShown";
import { pagesMovePreference } from "../designPreferences";
import { intersects, lieOf, readsReversed, unionOf } from "./geometry";
import { unwrapEdits, wrapEdits } from "./wrapPlaced";
import {
  innerElement,
  resetEdits,
  splitInner,
  wordsChangedHere,
  wordsEverywhere,
} from "./instanceSets";
import { loosePagesChosen } from "./loosePages";
import { addScreen, copyScreens } from "./screenCopies";
import { focusCanvas, focusProperties, focusProperty } from "./canvasFocus";

/** What the canvas's host does for an act it cannot do itself. */
export interface CanvasActHost {
  /**
   * ⌘K: ask the Mate about what is selected; with `words`, they follow the chip (never sent); with
   * `about`, the chip is that (a prepared ask's machine half behind it).
   */
  readonly ask?: ((ask?: PreparedAsk, about?: PointedDesign) => void) | undefined;
  /** ⌘F: find a layer. */
  readonly find?: (() => void) | undefined;
  /** What the coding agent the composer sends to can do, and the Mate's others that draw. */
  readonly agent?: DesignAgent | undefined;
  /** Opens a screen's file in the Files tab. */
  readonly openFile?: ((file: string) => void) | undefined;
  /** Copies a link that opens the conversation with this screen in view. */
  readonly copyLink?: ((file: string) => void) | undefined;
  /** Renames, duplicates, copies out or deletes the open design itself; absent for one who only looks. */
  readonly designAct?:
    | ((act: "rename" | "duplicate" | "copy" | "download" | "delete") => void)
    | undefined;
}

export type CanvasActGroup =
  | "Tools"
  | "Edit"
  | "Pictures"
  | "Arrange"
  | "Align"
  | "Type"
  | "Pages"
  | "View"
  | "Export";

export interface CanvasAct {
  readonly id: string;
  readonly name: string;
  /** Other words it is looked for by in ⌘P, as other tools name it (`auto layout`). */
  readonly words?: string;
  readonly group: CanvasActGroup;
  /** As shown beside its name: `⌘D`, `⇧A`. */
  readonly keys: string | null;
  /** Whether it can act on what is selected now; an act that cannot stays listed, disabled. */
  readonly can: (session: DesignSession) => boolean;
  /**
   * Whether it is offered at all here: the agent behind the composer can do it, it fits this
   * design (its opposite is offered instead). Absent: always.
   */
  readonly offered?: (host: CanvasActHost, session: DesignSession) => boolean;
  /** An act that asks the page before it writes returns its promise: what comes after waits (`inTurn`). */
  readonly run: (store: DesignSessionStore, host: CanvasActHost) => void | Promise<unknown>;
  /**
   * It changes only what the hand holds (a tool), nothing on a page: done at once, never after
   * the acts pressed before it, so the press that follows it finds it done.
   */
  readonly now?: true;
}

/** A person's press of an act, from any way in (a key, a menu, a tool): in its turn (`inTurn`). */
export function runAct(store: DesignSessionStore, act: CanvasAct, host: CanvasActHost) {
  if (act.now === true) {
    if (act.can(store.getState())) void act.run(store, host);
    return;
  }
  store.getState().inTurn(() => (act.can(store.getState()) ? act.run(store, host) : undefined));
}

// ── What is selected ───────────────────────────────────────────────────────────────────────────

const picked = (session: DesignSession) =>
  session.selection.kind === "nodes" ? session.selection : null;
/**
 * The picked as an act that carries them takes them (`carrierOf`): each one's carrier, with how
 * deep in it the picked one stands, to pick it again after (`pickCarried`).
 */
export const carriedPicked = (session: DesignSession) => {
  const nodes = picked(session);
  const tree = nodes ? session.tree(nodes.screen) : null;
  if (!nodes || !tree) return null;
  const each = nodes.nodes.map((node) =>
    node.includes("/") ? { carrier: node, depth: 0 } : carrierOf(tree, node),
  );
  const carriers = [...new Set(each.map((one) => one.carrier))];
  return {
    screen: nodes.screen,
    nodes: carriers,
    depths: carriers.map((carrier) => each.find((one) => one.carrier === carrier)!.depth),
  };
};
/** After an act that carried them, what was picked is picked again, in what carries it now. */
export const pickCarried = (
  store: DesignSessionStore,
  screen: string,
  carriers: ReadonlyArray<NodeId>,
  depths: ReadonlyArray<number>,
) => {
  if (depths.every((depth) => depth === 0)) return;
  const session = store.getState();
  const tree = session.tree(screen);
  if (!tree) return;
  const inner = carriers.flatMap((carrier, at) => {
    const node = carriedIn(tree, carrier, depths[at] ?? 0);
    return node === null ? [] : [node];
  });
  if (inner.length > 0) session.select({ kind: "nodes", screen, nodes: inner });
};
const anyPicked = (session: DesignSession) => picked(session) !== null;
const editsPicked = (session: DesignSession) => session.mayEdit && anyPicked(session);
/**
 * Whether what is picked can be ungrouped: groups, never an element that is a text (words with
 * their marks, `holdsWords`), whose words have no element of their own to stand in.
 */
const ungroupable = (session: DesignSession) => {
  const nodes = picked(session);
  const tree = nodes === null ? null : session.tree(nodes.screen);
  return nodes !== null && tree !== null && nodes.nodes.every((node) => !holdsWords(tree, node));
};
const always = () => true;
const nodesPicked = (session: DesignSession, least: number) =>
  session.mayEdit && (picked(session)?.nodes.length ?? 0) >= least;
const screensPicked = (session: DesignSession, least: number) =>
  session.mayEdit &&
  session.selection.kind === "screens" &&
  session.selection.screens.length >= least;

/** A length as written into a file: whole pixels, as a designer sets them. */
export const px = (value: number) => `${Math.round(value)}px`;

const looksOf = async (store: DesignSessionStore, screen: string, nodes: ReadonlyArray<NodeId>) =>
  (await (await store.getState().wake(screen))?.looks(nodes)) ?? [];

const isFree = (look: NodeLook) => look.position === "absolute" || look.position === "fixed";

/** The selected elements' own source, one after another: what a copy carries. */
export function selectedSource(session: DesignSession): string | null {
  const nodes = picked(session);
  if (!nodes) return null;
  const text = session.files.get(nodes.screen)?.text;
  const tree = session.tree(nodes.screen);
  if (!text || !tree) return null;
  return nodes.nodes.map((node) => nodeSource(text, tree, node).trim()).join("\n");
}

/** The one element selected, as a picture can take it; null for anything else. */
export function pictureTarget(session: DesignSession): PictureTarget | null {
  const nodes = picked(session);
  if (!nodes || nodes.nodes.length !== 1) return null;
  const node = session.tree(nodes.screen)?.nodes.get(nodes.nodes[0]!);
  return node === undefined ? null : pictureTargetOf(node);
}

/** The one picture element selected, with a file: what a picture's own acts work on. */
function pictureElement(session: DesignSession): { screen: string; node: NodeId } | null {
  const target = pictureTarget(session);
  const nodes = picked(session);
  if (!nodes || target?.kind !== "image" || target.file === null) return null;
  return { screen: nodes.screen, node: nodes.nodes[0]! };
}

/** The one picture selected that the photo editor opens (`photoOf`): one saved in this design. */
function photoInHand(session: DesignSession): { screen: string; node: NodeId } | null {
  const picture = pictureElement(session);
  return picture && photoOf(session, picture.screen, picture.node) ? picture : null;
}

/** Puts the picture ask for the selected element in the composer, with its size on its screen. */
async function askPicture(store: DesignSessionStore, host: CanvasActHost, act: PictureAct) {
  const session = store.getState();
  const nodes = picked(session);
  const target = pictureTarget(session);
  if (!nodes || target === null) return;
  const [look] = await looksOf(store, nodes.screen, nodes.nodes);
  if (!look) return;
  host.ask?.(pictureAsk({ act, target, width: look.box.width, height: look.box.height }));
}

/** Whether the project's other designs are offered this one's components and variables. */
function setOffered(store: DesignSessionStore, isLibrary: boolean) {
  store.getState().changeManifest((manifest) => ({ ...manifest, isLibrary }));
}

/** Every open note pinned to a screen, each on its own next version of that screen. */
const notesOnCopies = (session: DesignSession) =>
  openNotesOnCopiesAsk({
    notes: session.manifest.notes,
    copiesOf: (screen, count) =>
      nextVersionFiles(versionOfFile(screen)?.base ?? screen, session.screens, count),
  });

const pictureAct = (act: PictureAct, name: string): CanvasAct => ({
  id: `picture-${act}`,
  name,
  group: "Pictures",
  keys: null,
  can: (session) => {
    const target = pictureTarget(session);
    return session.mayEdit && target !== null && pictureActFits(act, target);
  },
  offered: (host) => host.ask !== undefined && host.agent !== undefined,
  run: (store, host) => runPicture(store, host, act),
});

/**
 * A picture act by its route: this conversation's agent draws it; another of the Mate's draws it
 * for this one ask (the composer shows the switch before sending and takes the person's agent back
 * after); one that cannot take a turn here says so; with none, the one sign-in opens.
 */
export function runPicture(store: DesignSessionStore, host: CanvasActHost, act: PictureAct) {
  const agent = host.agent;
  if (agent === undefined) return;
  const route = pictureRoute(act, agent.pictures, agent.drawers);
  switch (route.kind) {
    case "here":
      void askPicture(store, host, act);
      return;
    case "with":
      agent.drawWith?.(route.drawer);
      void askPicture(store, host, act);
      return;
    case "blocked":
      store
        .getState()
        .say(
          `${route.drawer.name} makes pictures, but this conversation cannot hand it one turn: ask it in a conversation on ${route.drawer.name}.`,
        );
      return;
    case "sign-in":
      agent.signIn?.(PICTURE_SIGN_INS[0]);
      return;
  }
}

// ── Acts on elements ───────────────────────────────────────────────────────────────────────────

export function selectAll(store: DesignSessionStore) {
  const session = store.getState();
  const nodes = picked(session);
  if (nodes) {
    const tree = session.tree(nodes.screen);
    const parent = tree?.nodes.get(nodes.nodes[0]!)?.parent;
    const siblings = parent ? (tree?.nodes.get(parent)?.children ?? []) : [];
    session.select({ kind: "nodes", screen: nodes.screen, nodes: siblings });
    return;
  }
  if (session.selection.kind === "screens" && session.selection.screens.length === 1) {
    const screen = session.selection.screens[0]!;
    const tree = session.tree(screen);
    const top = tree?.nodes.get(tree.body)?.children ?? [];
    if (top.length > 0) session.select({ kind: "nodes", screen, nodes: top });
    return;
  }
  session.select({ kind: "screens", screens: session.screens });
}

/** Escape: out of a held tool, a drawing tool, a crop, then nothing is chosen, as in Figma. */
export function letGo(store: DesignSessionStore) {
  const session = store.getState();
  if (session.heldTool) session.holdTool(null);
  if (session.tool !== "move") {
    session.setTool("move");
    return;
  }
  if (!endCrop(store)) session.select(NOTHING_SELECTED);
}

/** ⇧Enter: what holds the selection, a level at a time, then its page. */
export function goOut(store: DesignSessionStore) {
  const session = store.getState();
  const selection = session.selection;
  if (selection.kind === "nodes") {
    const tree = session.tree(selection.screen);
    // Inside a use of a component: its element's parent there, and from its outermost the use.
    const inner = splitInner(selection.nodes[0]!);
    if (inner) {
      const tag = tree?.nodes.get(inner.instance)?.tag;
      const name = tag === undefined ? null : partNameOf(tag);
      const partText = name === null ? undefined : session.files.get(partFileOf(name))?.text;
      const part = partText === undefined ? null : readScreen(partText);
      const up = part?.nodes.get(inner.inner)?.parent;
      const outermost =
        !part || !up || up === part.body || part.nodes.get(up)?.parent === part.body;
      session.select({
        kind: "nodes",
        screen: selection.screen,
        nodes: [outermost ? inner.instance : `${inner.instance}/${up}`],
      });
      return;
    }
    const parent = tree?.nodes.get(selection.nodes[0]!)?.parent ?? null;
    if (!tree || !parent || parent === tree.body) {
      session.select({ kind: "screens", screens: [selection.screen] });
    } else session.select({ kind: "nodes", screen: selection.screen, nodes: [parent] });
  }
}

/** Enter: into what is selected; words start typing. */
/**
 * The one selected element when it holds words a person can write in: a text of the page with
 * whatever marks stand in it, or a text inside a use of a component. Null for anything else.
 */
function wordsOf(
  session: DesignSession,
): { readonly screen: string; readonly node: NodeId } | null {
  const selection = session.selection;
  if (!session.mayEdit) return null;
  // A right press says itself which words it was on, whatever is selected around them.
  if (session.menu?.kind === "context" && session.menu.words) return session.menu.words;
  if (selection.kind !== "nodes" || selection.nodes.length !== 1) return null;
  const node = selection.nodes[0]!;
  if (node.includes("/")) {
    return innerElement(session, selection.screen, node)?.writable
      ? { screen: selection.screen, node }
      : null;
  }
  const tree = session.tree(selection.screen);
  return tree && holdsWords(tree, node) ? { screen: selection.screen, node } : null;
}

/** Writes in the selected words: every word selected, the cursor in them. */
function editWords(store: DesignSessionStore) {
  const words = wordsOf(store.getState());
  if (words === null) return;
  store.getState().select({ kind: "nodes", screen: words.screen, nodes: [words.node] });
  store.getState().setEditingText(words);
}

/** The screens as the canvas is read (`pagesInOrder`). */
const screensInOrder = (session: DesignSession): ReadonlyArray<string> =>
  pagesInOrder(session.screens, session.places);

/**
 * Tab and ⇧Tab: what stands beside the selected, the next or the one before, going round: an
 * element's siblings, a screen's neighbours as the canvas is read. From several selected (all a
 * screen holds, after ↵) the first of them, or the last.
 */
export function walk(store: DesignSessionStore, step: 1 | -1) {
  const session = store.getState();
  const selection = session.selection;
  const beside = <T>(all: ReadonlyArray<T>, picked: ReadonlyArray<T>): T | undefined => {
    if (picked.length !== 1) return step > 0 ? picked[0] : picked.at(-1);
    const at = all.indexOf(picked[0]!);
    return at < 0 ? all[0] : all[(at + step + all.length) % all.length];
  };
  if (selection.kind === "screens") {
    const next = beside(screensInOrder(session), selection.screens);
    if (next !== undefined) session.select({ kind: "screens", screens: [next] });
    return;
  }
  if (selection.kind !== "nodes") return;
  const tree = session.tree(selection.screen);
  const parent = tree?.nodes.get(selection.nodes[0] ?? "")?.parent;
  const siblings = parent ? (tree?.nodes.get(parent)?.children ?? []) : [];
  const next = beside(siblings, selection.nodes);
  if (next !== undefined)
    session.select({ kind: "nodes", screen: selection.screen, nodes: [next] });
}

export function goIn(store: DesignSessionStore) {
  const session = store.getState();
  // With the note tool, Enter puts the note down where the keys stand: no pointer needed.
  if (session.tool === "note" && session.mayEdit) {
    putNote(store, noteSpot(session));
    return;
  }
  const selection = session.selection;
  // With nothing in hand the keys start at the first screen.
  if (selection.kind === "none") {
    const first = screensInOrder(session)[0];
    if (first !== undefined) session.select({ kind: "screens", screens: [first] });
    return;
  }
  if (selection.kind === "screens" && selection.screens.length === 1) {
    const screen = selection.screens[0]!;
    const tree = session.tree(screen);
    const top = tree?.nodes.get(tree.body)?.children ?? [];
    if (top.length > 0) session.select({ kind: "nodes", screen, nodes: top });
    return;
  }
  if (selection.kind !== "nodes") return;
  const tree = session.tree(selection.screen);
  if (!tree) return;
  // Words, in the page or inside a use of a component, are written in.
  if (wordsOf(session) !== null) {
    editWords(store);
    return;
  }
  const only = selection.nodes.length === 1 ? tree.nodes.get(selection.nodes[0]!) : undefined;
  if (only?.typable && session.mayEdit) {
    session.setEditingText({ screen: selection.screen, node: only.id });
    return;
  }
  // Inside an instance, its component's elements: named `instance/node`, as a double press names them.
  const inside = (node: NodeId): ReadonlyArray<NodeId> => {
    const ids = splitInner(node);
    const instance = tree.nodes.get(ids?.instance ?? node);
    const name = instance === undefined ? null : partNameOf(instance.tag);
    const partTree = name === null ? null : session.tree(partFileOf(name));
    // A joined shape's outline is drawn from its parts: the parts are what a hand takes.
    if (instance === undefined || partTree === null)
      return (tree.nodes.get(node)?.children ?? []).filter(
        (child) => !isJoinedOutline(tree.nodes.get(child)),
      );
    return (partTree.nodes.get(ids?.inner ?? partTree.body)?.children ?? []).map(
      (child) => `${instance.id}/${child}`,
    );
  };
  const children = selection.nodes.flatMap(inside);
  if (children.length > 0)
    session.select({ kind: "nodes", screen: selection.screen, nodes: children });
}

/**
 * `places` along the parent's order (one, or a grid's line), or to its end; `index` is a gap
 * among the children.
 */
export function order(
  store: DesignSessionStore,
  step: 1 | -1,
  toEnd: boolean,
  places = 1,
  /** The run of presses it is one of: one change with them (`nudge`'s `hold`). */
  run?: string,
) {
  const session = store.getState();
  const nodes = carriedPicked(session);
  const tree = nodes ? session.tree(nodes.screen) : null;
  const parent = nodes && tree ? tree.nodes.get(nodes.nodes[0]!)?.parent : null;
  if (!nodes || !tree || !parent) return;
  const children = tree.nodes.get(parent)?.children ?? [];
  // Moved among its sibling elements: the words and spaces between them take no place of their
  // own, so the frontmost brought forward (or the backmost back) goes nowhere, and makes no step.
  const elements = children.filter((child) => tree.nodes.get(child)?.tag);
  const at = nodes.nodes.map((n) => elements.indexOf(n)).filter((i) => i >= 0);
  if (at.length === 0) return;
  const first = Math.min(...at);
  const last = Math.max(...at);
  if (step > 0 ? last === elements.length - 1 : first === 0) return;
  const index = toEnd
    ? step > 0
      ? children.length
      : 0
    : step > 0
      ? children.indexOf(elements[Math.min(elements.length - 1, last + places)]!) + 1
      : children.indexOf(elements[Math.max(0, first - places)]!);
  const done = session.edit(nodes.screen, { kind: "move", nodes: nodes.nodes, parent, index }, run);
  // A copy moved past the twin it was made from leaves the page's words as they were: what is
  // chosen still goes where it went, so the next arrow moves it on.
  if (!done) return;
  // By the ids of what it moved, on the page as it stands now (`chosenIn`).
  const chosen = chosenIn(store.getState().files.get(nodes.screen), done);
  if (chosen.length > 0 && done.text === session.files.get(nodes.screen)?.text)
    session.select({ kind: "nodes", screen: nodes.screen, nodes: chosen });
  pickCarried(store, nodes.screen, chosen, nodes.depths);
}

/** Presses that came while the page was asked where the selected stand: they go with its answer. */
const asking = new WeakMap<
  DesignSessionStore,
  { readonly asked: string; dx: number; dy: number; across: number; down: number }
>();

/**
 * Where the canvas's own page puts free elements on the axes `dx`, `dy` move them, from their
 * `left` and `top` as written; null where it does not say so of every one (a place written in a way
 * only the page reads, a part of a joined shape, an element inside an instance).
 */
function writtenPlaces(
  session: DesignSession,
  screen: string,
  nodes: ReadonlyArray<NodeId>,
  dx: number,
  dy: number,
  theme: string | null,
): Map<NodeId, Point> | null {
  const tree = session.tree(screen);
  if (!tree) return null;
  const places = new Map<NodeId, Point>();
  for (const node of nodes) {
    const element = tree.nodes.get(node);
    if (!element || joinKindOf(tree.nodes.get(element.parent ?? "")) !== null) return null;
    const said = (property: string) =>
      writtenValue(element.attributes, property, theme, tree.head.width);
    const length = (property: string) => {
      const px = /^(-?\d*\.?\d+)px$/u.exec(said(property) ?? "")?.[1];
      return px === undefined ? null : Number(px);
    };
    const position = said("position");
    const x = dx === 0 ? 0 : length("left");
    const y = dy === 0 ? 0 : length("top");
    if ((position !== "absolute" && position !== "fixed") || x === null || y === null) return null;
    places.set(node, { x, y });
  }
  return places;
}

/**
 * The arrows: every press counts, at any speed, and the presses of one hold of the key (`hold`, the
 * act the key's press began) are one act, however long and whatever lands meanwhile. Each press
 * moves on from where the canvas's page puts them now, whatever was written there since the last
 * (an agent's write, a save's answer, another person's step): never from the frame's picture of
 * the page, which may not show the last presses yet. The frame is asked only where the page does
 * not say it, and once: the presses meanwhile go with its answer.
 */
/** The theme each canvas's held arrow reads and writes its places by: the one at its first press. */
const holdThemes = new WeakMap<
  DesignSessionStore,
  { readonly hold: string; readonly theme: string | null }
>();

export async function nudge(store: DesignSessionStore, dx: number, dy: number, hold: string) {
  const state = store.getState();
  // A hold is one act of one hand: it reads one theme, the one it began on. A spacing changed by
  // somebody meanwhile would turn the place it wrote at one step into another at the next.
  const now = state.files.get(THEME_FILE)?.text ?? null;
  const known = holdThemes.get(store);
  const theme = known?.hold === hold ? known.theme : now;
  if (known?.hold !== hold) holdThemes.set(store, { hold, theme });
  // Selected screens are nudged on the canvas, as their elements are inside them; a loose thing
  // with its page.
  const screens =
    loosePagesChosen(state) ??
    (state.selection.kind === "screens" ? state.selection.screens : null);
  if (screens !== null) {
    if (!state.mayEdit) return;
    const moves = new Map(
      screens.flatMap((screen) => {
        const box = screenBox(state, screen);
        return box
          ? [[screen, { x: Math.round(box.x + dx), y: Math.round(box.y + dy) }] as const]
          : [];
      }),
    );
    if (moves.size > 0) state.placeScreens(moves, { run: hold });
    return;
  }
  const nodes = picked(state);
  if (!nodes) return;
  /**
   * Writes only the way it moved: what another person moves the other way meanwhile stands, here
   * and wherever the write is made again on their change. `pin`: it stands nowhere yet, so both.
   */
  const write = (from: ReadonlyMap<NodeId, Point>, byX: number, byY: number, pin = false) => {
    const placeOf = (at: Point) => ({
      ...(pin || byX !== 0 ? { left: px(at.x + byX) } : {}),
      ...(pin || byY !== 0 ? { top: px(at.y + byY) } : {}),
    });
    // The others see each press as it is pressed, before the change reaches their page.
    store
      .getState()
      .pressed(nodes.screen, new Map([...from].map(([node, at]) => [node, placeOf(at)])));
    const done = store.getState().edit(
      nodes.screen,
      [...from].map(([node, at]) => ({ kind: "style" as const, nodes: [node], set: placeOf(at) })),
      hold,
      theme,
    );
    // Not taken: the look shown at once goes, the page stands as it is.
    if (done === null)
      store
        .getState()
        .frame(nodes.screen)
        ?.post({
          kind: "pressed",
          looks: Object.fromEntries(
            [...from].map(([node, at]) => [
              node,
              Object.fromEntries(Object.keys(placeOf(at)).map((name) => [name, null])),
            ]),
          ),
        });
    return done;
  };

  const asked = `${hold}:${nodes.screen}:${nodes.nodes.join()}`;
  const waiting = asking.get(store);
  if (waiting?.asked === asked) {
    waiting.dx += dx;
    waiting.dy += dy;
    waiting.across += Math.sign(dx);
    waiting.down += Math.sign(dy);
    return;
  }
  const written = writtenPlaces(state, nodes.screen, nodes.nodes, dx, dy, theme);
  if (written !== null) {
    write(written, dx, dy);
    return;
  }
  const presses = { asked, dx, dy, across: Math.sign(dx), down: Math.sign(dy) };
  asking.set(store, presses);
  const looks = await looksOf(store, nodes.screen, nodes.nodes);
  // Parts of a joined shape move by their own numbers, the outline and the shape following.
  const joined = await joinedDragOf(store.getState(), nodes.screen, nodes.nodes);
  if (asking.get(store) === presses) asking.delete(store);
  const first = looks[0];
  if (!first) return;
  const start = unionOf(looks.map((look) => look.box));
  if (joined && start) {
    const to = { ...start, x: start.x + presses.dx, y: start.y + presses.dy };
    store.getState().edit(nodes.screen, joinedEdits(joined, start, to), hold);
    return;
  }
  if (isFree(first)) {
    const pin = looks.some(
      (look) =>
        !Number.isFinite(Number.parseFloat(look.style.left ?? "")) ||
        !Number.isFinite(Number.parseFloat(look.style.top ?? "")),
    );
    write(
      new Map(
        looks.map((look) => {
          const parent = look.parent?.box ?? { x: 0, y: 0 };
          const left = Number.parseFloat(look.style.left ?? "");
          const top = Number.parseFloat(look.style.top ?? "");
          return [
            look.node,
            {
              x: Number.isFinite(left) ? left : look.box.x - parent.x,
              y: Number.isFinite(top) ? top : look.box.y - parent.y,
            },
          ] as const;
        }),
      ),
      presses.dx,
      presses.dy,
      pin,
    );
    return;
  }
  // In flow, an arrow moves it along the way its parent lays its children: left and right in a
  // row, up and down in a column, and in a grid one place sideways or one line up or down. An
  // arrow across that way does nothing: a column is not turned over by a slip onto →.
  // What carries it (a row round its link) is what steps, along the way its own parent lays out.
  const carried = carriedPicked(store.getState());
  const carrier = carried?.nodes[0];
  const layout =
    carrier === undefined || carrier === nodes.nodes[0]
      ? first.parentLayout
      : ((await looksOf(store, nodes.screen, [carrier]))[0]?.parentLayout ?? first.parentLayout);
  const tree = store.getState().tree(nodes.screen);
  const parent = carrier === undefined ? undefined : tree?.nodes.get(carrier)?.parent;
  // A word inside a line of words has no place of its own to step to: moved among the line's
  // other marks it would carry its words past theirs. An arrow moves nothing there.
  if (layout === "flow" && tree && parent != null && holdsWords(tree, parent)) return;
  if (layout === "grid" && presses.down !== 0) {
    const siblings = parent
      ? await looksOf(store, nodes.screen, tree!.nodes.get(parent)!.children)
      : [];
    const top = siblings[0]?.box.y;
    const columns = siblings.filter((each) => each.box.y === top).length;
    if (columns > 0)
      order(store, presses.down > 0 ? 1 : -1, false, columns * Math.abs(presses.down), hold);
    return;
  }
  const across = layout === "row" || layout === "grid";
  const along = across ? presses.across : presses.down;
  if (along === 0) return;
  // Where its parent lays its children the other way (right to left, a reversed row or column),
  // the arrow steps the way it points, as a pull there does (`readsReversed`); flow never does.
  const siblings =
    layout !== "flow" && parent && tree
      ? await looksOf(store, nodes.screen, tree.nodes.get(parent)?.children ?? [])
      : [];
  const back = readsReversed(siblings, across ? "row" : "column");
  order(store, along > 0 !== back ? 1 : -1, false, Math.abs(along), hold);
}

/** The last ⌘D's copies and where what they copy stood, while they are what is selected. */
const copied = new WeakMap<
  DesignSessionStore,
  {
    readonly screen: string;
    readonly copies: ReadonlyArray<NodeId>;
    readonly at: ReadonlyArray<Box>;
  }
>();

/** Copies an ⌥ drag made, and where what they copy stood: a ⌘D next goes as far on (c1/1.22). */
export function rememberCopies(
  store: DesignSessionStore,
  screen: string,
  copies: ReadonlyArray<NodeId>,
  at: ReadonlyArray<Box>,
) {
  copied.set(store, { screen, copies, at });
}

/**
 * ⌘D: copies of the selected, selected. Copies of the last copies, once those were moved, go as far
 * on again, as in Figma: copy, move, ⌘D, ⌘D lays an even row.
 */
async function duplicateNodes(store: DesignSessionStore) {
  const nodes = carriedPicked(store.getState());
  if (!nodes) return;
  const looks = await looksOf(store, nodes.screen, nodes.nodes);
  const session = store.getState();
  const text = session.files.get(nodes.screen)?.text;
  if (text === undefined) return;
  const duplicate = { kind: "duplicate" as const, nodes: nodes.nodes };
  const last = copied.get(store);
  const again =
    last?.screen === nodes.screen &&
    last.copies.length === looks.length &&
    last.copies.every((node, at) => node === nodes.nodes[at]);
  const moves = again
    ? looks.map((look, at) => ({ x: look.box.x - last.at[at]!.x, y: look.box.y - last.at[at]!.y }))
    : [];
  const by = moves[0];
  const onward =
    by !== undefined &&
    (by.x !== 0 || by.y !== 0) &&
    moves.every((move) => move.x === by.x && move.y === by.y) &&
    looks.every(isFree);
  // Inside an instance a copy is the session's to make (`innerEdits`): no onward step there.
  const plain = nodes.nodes.some((node) => node.includes("/"));
  const made =
    onward && !plain
      ? applyEdit(text, duplicate, session.files.get(THEME_FILE)?.text ?? null)
      : null;
  const edits: ScreenEdit[] = [duplicate];
  if (made && by)
    made.selection.forEach((node, at) => {
      const look = looks[at];
      if (!look) return;
      const parent = look.parent?.box ?? { x: 0, y: 0 };
      const left = Number.parseFloat(look.style.left ?? "");
      const top = Number.parseFloat(look.style.top ?? "");
      edits.push({
        kind: "style",
        nodes: [node],
        set: {
          left: px((Number.isFinite(left) ? left : look.box.x - parent.x) + by.x),
          top: px((Number.isFinite(top) ? top : look.box.y - parent.y) + by.y),
        },
      });
    });
  const done = session.edit(nodes.screen, edits);
  const copies = store.getState().selection;
  if (done === null || copies.kind !== "nodes") return;
  // Where what was copied stands: the next ⌘D on the copies goes as far on from there as they are.
  copied.set(store, {
    screen: nodes.screen,
    copies: copies.nodes,
    at: looks.map((look) => look.box),
  });
  pickCarried(store, nodes.screen, copies.nodes, nodes.depths);
}

/**
 * ⇧A on things that lie on a box selected with them, as Figma takes it: the box becomes the
 * layout's ground. They go into it, in its flow, and it lays them out with the room they had
 * from its edges as its padding, as large as they make it. False where no such box is chosen.
 */
function groundLayout(store: DesignSessionStore, screen: string, looks: ReadonlyArray<NodeLook>) {
  const session = store.getState();
  const tree = session.tree(screen);
  const text = session.files.get(screen)?.text;
  if (tree === null || text === undefined || looks.length < 2 || !looks.every(isFree)) return false;
  const holds = (outer: Box, inner: Box) =>
    inner.x >= outer.x - 0.5 &&
    inner.y >= outer.y - 0.5 &&
    inner.x + inner.width <= outer.x + outer.width + 0.5 &&
    inner.y + inner.height <= outer.y + outer.height + 0.5;
  const ground = looks.find((look) => {
    const node = tree.nodes.get(look.node);
    return (
      node !== undefined &&
      node.children.length === 0 &&
      node.text === null &&
      looks.every((other) => other === look || holds(look.box, other.box))
    );
  });
  if (ground === undefined) return false;
  const lying = looks.filter((look) => look !== ground);
  const around = unionOf(lying.map((look) => look.box))!;
  const lie = lieOf(lying.map((look) => look.box));
  const along = lying.toSorted((a, b) =>
    lie.direction === "row" ? a.box.x - b.box.x : a.box.y - b.box.y,
  );
  const theme = session.files.get(THEME_FILE)?.text ?? null;
  const steps: ScreenEdit[] = [
    {
      kind: "style",
      nodes: lying.map((look) => look.node),
      set: { position: null, left: null, top: null, right: null, bottom: null },
    },
    { kind: "move", nodes: along.map((look) => look.node), parent: ground.node, index: 0 },
  ];
  // Where the ground stands once they are in it: its id in the text the move leaves.
  let now = text;
  for (const step of steps) {
    const done = applyEdit(now, step, theme);
    if (!done) return false;
    now = done.text;
  }
  const followed = followNodes(tree, readScreen(now), [ground.node]).get(ground.node);
  if (followed === undefined) return false;
  const box = ground.box;
  session.edit(screen, [
    ...steps,
    {
      kind: "style",
      nodes: [followed],
      set: {
        display: "flex",
        "flex-direction": lie.direction,
        gap: px(lie.gap),
        "padding-left": px(around.x - box.x),
        "padding-top": px(around.y - box.y),
        "padding-right": px(box.x + box.width - (around.x + around.width)),
        "padding-bottom": px(box.y + box.height - (around.y + around.height)),
        width: null,
        height: null,
      },
    },
  ]);
  return true;
}

/**
 * ⇧A: the selected things in one layout that keeps how they lie (`lieOf`): their direction, the
 * room between them, and its own width no wider than they need unless one of them fills its
 * parent. Things placed freely are wrapped where they stand: the layout takes their place and
 * they flow inside it. One container alone becomes that layout itself, or stops being one.
 */
async function addFlexLayout(store: DesignSessionStore) {
  const nodes = picked(store.getState());
  if (!nodes) return;
  const tree = store.getState().tree(nodes.screen);
  const only = nodes.nodes.length === 1 ? tree?.nodes.get(nodes.nodes[0]!) : undefined;
  if (only && only.children.length > 0) {
    const [look, ...inside] = await looksOf(store, nodes.screen, [only.id, ...only.children]);
    const flex = look?.style.display?.includes("flex");
    if (flex && look) {
      store.getState().edit(nodes.screen, layoutRemoved(look, inside, tree!));
      return;
    }
    // What lies in it pinned where it was joins the flow, as Figma's auto layout takes it in, and
    // the frame is as large as the layout makes it (its size was only the box around them). Its
    // height hugs in any case (2/25): a frame made round one row, made a list, holds every row.
    const free = inside.filter(isFree);
    const lie = lieOf(inside.map((each) => each.box));
    store.getState().edit(nodes.screen, [
      {
        kind: "style",
        nodes: nodes.nodes,
        set: {
          display: "flex",
          "flex-direction": lie.direction,
          gap: px(lie.gap),
          height: null,
          ...(free.length > 0 && free.length === inside.length ? { width: null } : {}),
        },
      },
      ...(free.length === 0
        ? []
        : [
            {
              kind: "style" as const,
              nodes: free.map((each) => each.node),
              set: { position: null, left: null, top: null, right: null, bottom: null },
            },
          ]),
    ]);
    return;
  }
  const looks = await looksOf(store, nodes.screen, nodes.nodes);
  if (groundLayout(store, nodes.screen, looks)) return;
  const boxes = looks.map((look) => look.box);
  const lie = lieOf(boxes);
  const parent = looks[0]?.parent?.box;
  // A text stands as wide as its words in it: one alone is hugged, never stretched to the column.
  const words = nodes.nodes.every((id) => {
    const node = tree?.nodes.get(id);
    return node !== undefined && node.text !== null && node.children.length === 0;
  });
  const fills =
    !words && parent !== undefined && boxes.some((box) => box.width >= parent.width - 1);
  store.getState().edit(
    nodes.screen,
    wrapEdits(
      looks,
      nodes.nodes,
      {
        display: "flex",
        "flex-direction": lie.direction,
        gap: px(lie.gap),
        ...(fills ? {} : { width: "fit-content" }),
      },
      "flow",
    ),
  );
}

/**
 * A layout taken away (⇧A on a row or a column): everything stays where it stands, as Figma's
 * does. The frame keeps its size; what it laid out is placed freely where it lies, a thing of
 * words as wide as its words (a width written would break them at a hair less), anything else at
 * its own size.
 */
function layoutRemoved(
  frame: NodeLook,
  inside: ReadonlyArray<NodeLook>,
  tree: ScreenTree,
): ReadonlyArray<ScreenEdit> {
  const at = {
    x: frame.box.x + (Number.parseFloat(frame.style["border-left-width"] ?? "") || 0),
    y: frame.box.y + (Number.parseFloat(frame.style["border-top-width"] ?? "") || 0),
  };
  const up = (value: number) => `${String(Math.ceil(value * 10) / 10)}px`;
  const near = (value: number) => `${String(Math.round(value * 10) / 10)}px`;
  return [
    {
      kind: "style",
      nodes: [frame.node],
      set: {
        display: null,
        "flex-direction": null,
        gap: null,
        width: up(frame.box.width),
        height: up(frame.box.height),
        ...(frame.position === "static" ? { position: "relative" } : {}),
      },
    },
    ...inside
      .filter((look) => !isFree(look))
      .map((look): ScreenEdit => {
        const node = tree.nodes.get(look.node);
        const words = node !== undefined && node.text !== null && node.children.length === 0;
        return {
          kind: "style",
          nodes: [look.node],
          set: {
            position: "absolute",
            left: near(
              look.box.x - at.x - (Number.parseFloat(look.style["margin-left"] ?? "") || 0),
            ),
            top: near(look.box.y - at.y - (Number.parseFloat(look.style["margin-top"] ?? "") || 0)),
            ...(words ? {} : { width: up(look.box.width), height: up(look.box.height) }),
          },
        };
      }),
  ];
}

/**
 * ⌘G and ⌥⌘G: the selected things in one group, or one frame. Things placed freely keep their
 * places in it and it is the box around them (`wrapEdits`); a frame around things in the flow
 * keeps how they lie. In a row or a column either lays them out as their parent did, its gap
 * too: nothing in it or after it moves.
 */
async function wrapSelection(store: DesignSessionStore, as: "group" | "frame") {
  const nodes = picked(store.getState());
  if (!nodes) return;
  const looks = await looksOf(store, nodes.screen, nodes.nodes);
  const free = looks.length > 0 && looks.every(isFree);
  const line = free ? undefined : looks[0]?.parentLayout;
  const parent =
    line === "row" || line === "column"
      ? store.getState().tree(nodes.screen)?.nodes.get(nodes.nodes[0]!)?.parent
      : undefined;
  const [laidBy] = parent ? await looksOf(store, nodes.screen, [parent]) : [];
  const gap = laidBy?.style[line === "row" ? "column-gap" : "row-gap"] ?? "";
  const style: Record<string, string> =
    laidBy && (line === "row" || line === "column")
      ? {
          display: "flex",
          "flex-direction": line,
          ...(Number.parseFloat(gap) > 0 ? { gap } : {}),
        }
      : as === "group" || free
        ? {}
        : { display: "flex", "flex-direction": lieOf(looks.map((look) => look.box)).direction };
  store.getState().edit(nodes.screen, wrapEdits(looks, nodes.nodes, style));
}

/** Takes every selected group away; what each held stays where it stands. */
async function ungroupSelection(store: DesignSessionStore) {
  const nodes = picked(store.getState());
  const tree = nodes ? store.getState().tree(nodes.screen) : null;
  if (!nodes || !tree) return;
  // The last in reading order goes first: taking a group away renames every element after it.
  const reading = [...tree.nodes.keys()];
  const groups = [...nodes.nodes]
    .sort((a, b) => reading.indexOf(b) - reading.indexOf(a))
    .map((node) => ({ node, children: tree.nodes.get(node)?.children ?? [] }));
  const looks = await looksOf(
    store,
    nodes.screen,
    groups.flatMap((group) => [group.node, ...group.children]),
  );
  const byNode = new Map(looks.map((look) => [look.node, look]));
  const edits = groups.flatMap((group) =>
    unwrapEdits(
      byNode.get(group.node),
      group.children.flatMap((child) => byNode.get(child) ?? []),
      group.node,
    ),
  );
  // Every place is written before any group goes: the places are read from the page as it stands.
  store
    .getState()
    .edit(nodes.screen, [
      ...edits.filter((each) => each.kind !== "unwrap"),
      ...edits.filter((each) => each.kind === "unwrap"),
    ]);
}

async function flip(store: DesignSessionStore, axis: "x" | "y") {
  const nodes = picked(store.getState());
  if (!nodes) return;
  const looks = await looksOf(store, nodes.screen, nodes.nodes);
  store.getState().edit(
    nodes.screen,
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
}

type Side = "left" | "center" | "right" | "top" | "middle" | "bottom";

async function align(store: DesignSessionStore, side: Side) {
  const session = store.getState();
  if (session.selection.kind === "screens") {
    alignScreens(store, side);
    return;
  }
  const nodes = picked(session);
  if (!nodes) return;
  const looks = await looksOf(store, nodes.screen, nodes.nodes);
  if (looks.length === 0) return;
  if (!looks.every(isFree)) {
    // In flow, an element aligns itself across its parent's axis.
    const value =
      side === "left" || side === "top"
        ? "flex-start"
        : side === "right" || side === "bottom"
          ? "flex-end"
          : "center";
    store
      .getState()
      .edit(nodes.screen, { kind: "style", nodes: nodes.nodes, set: { "align-self": value } });
    return;
  }
  const area =
    looks.length === 1
      ? (looks[0]!.parent?.box ?? looks[0]!.box)
      : (unionOf(looks.map((l) => l.box)) ?? looks[0]!.box);
  store.getState().edit(
    nodes.screen,
    looks.map((look) => {
      const parent = look.parent?.box ?? { x: 0, y: 0 };
      const { x, y } = alignedAt(look.box, area, side);
      return {
        kind: "style" as const,
        nodes: [look.node],
        set: { left: px(x - parent.x), top: px(y - parent.y) },
      };
    }),
  );
}

function alignedAt(box: Box, area: Box, side: Side): Point {
  let { x, y } = box;
  if (side === "left") x = area.x;
  if (side === "right") x = area.x + area.width - box.width;
  if (side === "center") x = area.x + (area.width - box.width) / 2;
  if (side === "top") y = area.y;
  if (side === "bottom") y = area.y + area.height - box.height;
  if (side === "middle") y = area.y + (area.height - box.height) / 2;
  return { x, y };
}

/** The browser's own picker of a colour anywhere on the screen, where it has one (Chromium). */
interface EyeDropperLike {
  open: () => Promise<{ sRGBHex: string }>;
}
declare const EyeDropper: (new () => EyeDropperLike) | undefined;

/**
 * I: a colour picked anywhere on the screen. With elements selected it becomes their own (their
 * words' for an element of words, else their ground), as the variable that has it when one does;
 * with none, it is copied. Either way the person is told what it is.
 */
async function pickColour(store: DesignSessionStore) {
  if (typeof EyeDropper === "undefined") {
    store.getState().say("This browser cannot pick a colour from the screen.");
    return;
  }
  let hex: string;
  try {
    hex = (await new EyeDropper().open()).sRGBHex;
  } catch {
    // Escape while picking: nothing changes.
    return;
  }
  const session = store.getState();
  const tokens = readTokens(session.files.get(THEME_FILE)?.text ?? "").tokens;
  const variable = variableOfColour(hex, tokens, session.screenTheme);
  const value = variable === null ? hex : `var(${variable.name})`;
  const named =
    variable === null ? hex.toUpperCase() : `${tokenLabel(variable.name)} (${hex.toUpperCase()})`;
  const nodes = picked(session);
  if (!nodes || !session.mayEdit) {
    void writeTextToClipboard(value, "colour").then(
      () => session.say(`Copied ${named}.`),
      () => session.say(`Picked ${named}.`),
    );
    return;
  }
  const tree = session.tree(nodes.screen);
  const words = nodes.nodes.every((node) => tree?.nodes.get(node)?.typable);
  session.edit(nodes.screen, {
    kind: "style",
    nodes: nodes.nodes,
    set: { [words ? "color" : "background-color"]: value },
  });
  session.say(`Picked ${named}${variable === null ? "; no variable has it" : ""}.`);
}

/** Equal gaps between three or more elements (free ones) or screens along one axis. */
async function distribute(store: DesignSessionStore, axis: "x" | "y") {
  const session = store.getState();
  if (session.selection.kind === "screens") {
    distributeScreens(store, axis);
    return;
  }
  const nodes = picked(session);
  if (!nodes || nodes.nodes.length < 3) return;
  const looks = (await looksOf(store, nodes.screen, nodes.nodes)).toSorted(
    (a, b) => a.box[axis] - b.box[axis],
  );
  if (!looks.every(isFree)) {
    store
      .getState()
      .say("Spreading evenly moves free elements; these stand in their parent's flow.");
    return;
  }
  const size = axis === "x" ? "width" : "height";
  const first = looks[0]!.box;
  const last = looks.at(-1)!.box;
  const used = looks.reduce((sum, look) => sum + look.box[size], 0);
  const gap = (last[axis] + last[size] - first[axis] - used) / (looks.length - 1);
  let cursor = first[axis];
  const edits: ScreenEdit[] = looks.map((look) => {
    const parent = look.parent?.box ?? { x: 0, y: 0 };
    const at = cursor;
    cursor += look.box[size] + gap;
    return {
      kind: "style",
      nodes: [look.node],
      set: axis === "x" ? { left: px(at - parent.x) } : { top: px(at - parent.y) },
    };
  });
  store.getState().edit(nodes.screen, edits);
}

/**
 * An element out of its parent's flow (Figma's absolute position): it stays where it shows, its
 * siblings close up, and a parent that places nothing freely yet becomes the one it is placed in.
 */
async function placeFreely(store: DesignSessionStore) {
  const nodes = picked(store.getState());
  if (!nodes) return;
  const looks = await looksOf(store, nodes.screen, nodes.nodes);
  if (looks.length === 0) return;
  const tree = store.getState().tree(nodes.screen);
  const edits: ScreenEdit[] = [];
  const parents = new Set<NodeId>();
  for (const look of looks) {
    const parent = tree?.nodes.get(look.node)?.parent;
    if (parent && parent !== tree?.body && look.parent?.position === "static") parents.add(parent);
    const origin = look.parent?.box ?? { x: 0, y: 0 };
    edits.push({
      kind: "style",
      nodes: [look.node],
      set: {
        position: "absolute",
        left: px(look.box.x - origin.x),
        top: px(look.box.y - origin.y),
        width: px(look.box.width),
      },
    });
  }
  if (parents.size > 0)
    edits.unshift({ kind: "style", nodes: [...parents], set: { position: "relative" } });
  store.getState().edit(nodes.screen, edits);
}

/** A style copied (⌥⌘C): the element's classes and its own style, as the file writes them. */
let copiedStyle: { readonly className: string | null; readonly style: string | null } | null = null;

function copyStyle(store: DesignSessionStore) {
  const session = store.getState();
  const nodes = picked(session);
  const node = nodes ? session.tree(nodes.screen)?.nodes.get(nodes.nodes[0]!) : undefined;
  if (!node) return;
  copiedStyle = {
    className: node.attributes.get("class") ?? null,
    style: node.attributes.get("style") ?? null,
  };
  session.say("Style copied");
}

/**
 * What says where an element stands and how big it is, not how it looks: a pasted look leaves
 * these as the element has them (as Figma's Paste properties does). Classes with any variant
 * before them (`md:w-80`), and the style's declarations.
 */
const PLACE_CLASS =
  /^(?:[a-z0-9-]+:)*-?(?:static|fixed|absolute|relative|sticky|(?:inset|inset-x|inset-y|top|right|bottom|left|start|end|w|h|size|min-w|max-w|min-h|max-h|m|mx|my|mt|mr|mb|ml|ms|me|translate-x|translate-y|translate|rotate|basis|self|justify-self|place-self|order|col|col-span|col-start|col-end|row|row-span|row-start|row-end|z)-.+|flex-1|flex-auto|flex-none|flex-initial|grow|grow-0|shrink|shrink-0)$/u;
const PLACE_STYLE =
  /^(?:position|inset|inset-.+|top|right|bottom|left|width|height|min-width|max-width|min-height|max-height|margin|margin-.+|transform|translate|rotate|flex|flex-grow|flex-shrink|flex-basis|align-self|justify-self|order|grid-column|grid-row|grid-area|z-index)$/u;

const classWords = (value: string | null) => (value ?? "").split(/\s+/u).filter(Boolean);
const declarations = (value: string | null) =>
  (value ?? "")
    .split(";")
    .map((each) => each.trim())
    .filter((each) => each.includes(":"));
const propertyOf = (declaration: string) =>
  declaration.slice(0, declaration.indexOf(":")).trim().toLowerCase();
const joinedOrNull = (parts: ReadonlyArray<string>, by: string) =>
  parts.length === 0 ? null : parts.join(by);

/** ⌥⌘V: the copied look on every selected element, its own look replaced, its place and size kept. */
function pasteStyle(store: DesignSessionStore) {
  const session = store.getState();
  const nodes = picked(session);
  const tree = nodes ? session.tree(nodes.screen) : null;
  if (!nodes || !tree || !copiedStyle) return;
  const look = copiedStyle;
  // The paste is what "Style copied" waited for: it goes as it is done.
  if (session.notice?.text === "Style copied") session.dismissNotice();
  session.edit(
    nodes.screen,
    nodes.nodes.flatMap((id) => {
      const node = tree.nodes.get(id);
      if (!node) return [];
      const className = joinedOrNull(
        [
          ...classWords(node.attributes.get("class") ?? null).filter((word) =>
            PLACE_CLASS.test(word),
          ),
          ...classWords(look.className).filter((word) => !PLACE_CLASS.test(word)),
        ],
        " ",
      );
      const style = joinedOrNull(
        [
          ...declarations(node.attributes.get("style") ?? null).filter((each) =>
            PLACE_STYLE.test(propertyOf(each)),
          ),
          ...declarations(look.style).filter((each) => !PLACE_STYLE.test(propertyOf(each))),
        ],
        "; ",
      );
      return [
        { kind: "attribute" as const, nodes: [id], name: "class", value: className },
        { kind: "attribute" as const, nodes: [id], name: "style", value: style },
      ];
    }),
  );
}

// ── Acts on screens ────────────────────────────────────────────────────────────────────────────

const pickedScreens = (session: DesignSession): Array<{ file: string; box: Box }> =>
  session.selection.kind === "screens"
    ? session.selection.screens.flatMap((file) => {
        const box = screenBox(session, file);
        return box ? [{ file, box }] : [];
      })
    : [];

function alignScreens(store: DesignSessionStore, side: Side) {
  const session = store.getState();
  const screens = pickedScreens(session);
  const area = unionOf(screens.map((s) => s.box));
  if (!area || screens.length < 2) return;
  session.placeScreens(
    new Map(screens.map(({ file, box }) => [file, roundPoint(alignedAt(box, area, side))])),
  );
}

/** Equal gaps between the selected screens along one axis, the outer two kept. */
function distributeScreens(store: DesignSessionStore, axis: "x" | "y") {
  const session = store.getState();
  const screens = pickedScreens(session).toSorted((a, b) => a.box[axis] - b.box[axis]);
  if (screens.length < 3) return;
  const size = axis === "x" ? "width" : "height";
  const first = screens[0]!.box;
  const last = screens.at(-1)!.box;
  const used = screens.reduce((sum, s) => sum + s.box[size], 0);
  const gap = (last[axis] + last[size] - first[axis] - used) / (screens.length - 1);
  let cursor = first[axis];
  const moves = new Map<string, Point>();
  for (const { file, box } of screens) {
    moves.set(file, roundPoint(axis === "x" ? { x: cursor, y: box.y } : { x: box.x, y: cursor }));
    cursor += box[size] + gap;
  }
  session.placeScreens(moves);
}

/** The selected element inside an instance, when the instance changes it: its x-set. */
function innerSetOf(session: DesignSession): { screen: string; node: NodeId } | null {
  const picked = session.selection;
  if (!session.mayEdit || picked.kind !== "nodes" || picked.nodes.length !== 1) return null;
  const node = picked.nodes[0]!;
  if (!node.includes("/")) return null;
  const set = innerElement(session, picked.screen, node)?.set;
  return set === null || set === undefined ? null : { screen: picked.screen, node: set };
}

/** What takes away every change the selected instances make inside them. */
function instanceResets(session: DesignSession): ReadonlyArray<ScreenEdit> {
  const picked = session.selection;
  const tree = picked.kind === "nodes" ? session.tree(picked.screen) : null;
  if (!session.mayEdit || picked.kind !== "nodes" || !tree) return [];
  return picked.nodes.flatMap((node) => resetEdits(tree, node));
}

/**
 * How wide a tidy's lines run: of a few widths (one desktop screen to eight), the one at which the
 * whole design stands largest in the view as it is now. Written with the rows, so a later
 * change of the view moves nothing.
 */
function wrapThatFills(session: DesignSession, ordered: ReadonlyArray<string>): number {
  const { viewport, insetLeft, insetRight } = session;
  const width = Math.max(240, viewport.width - insetLeft - insetRight);
  const height = Math.max(240, viewport.height - 96);
  const screens = session.screens.flatMap((file) => {
    const head = session.tree(file)?.head;
    return head ? [{ file, head }] : [];
  });
  let best = { wrap: ROW_WRAP, zoom: 0 };
  for (let desktops = 1; desktops <= 8; desktops += 1) {
    const wrap = desktops * 1560;
    const laid = layDesign({
      screens,
      manifest: {
        ...session.manifest,
        places: {},
        rows: Object.fromEntries(ordered.map((file, n) => [file, { at: 1, n, wrap }])),
      },
      heights: session.heights,
    });
    const area = unionOf([
      ...[...laid.screens].flatMap(([file, box]) =>
        box ? [{ ...box, height: Math.max(box.height, session.heights.get(file) ?? 0) }] : [],
      ),
      ...laid.live.values(),
    ]);
    if (!area) continue;
    const zoom = Math.min(width / area.width, height / area.height);
    if (zoom > best.zoom * 1.02) best = { wrap, zoom };
  }
  return best.wrap;
}

/**
 * Tidy up: the screens by the rule new screens arrive by (`placeScreens`), the home first, then
 * in the reading order they stand in, each phone screen right after its desktop one, a version
 * back under its screen. The whole design leaves its places for rows, laid out as the screens
 * show, in view as ⇧1 shows it; a selection is laid the same way from where its first stands, at
 * places, brought into sight. One change, gliding there.
 */
function tidyScreens(store: DesignSessionStore) {
  const session = store.getState();
  const some = session.selection.kind === "screens" && session.selection.screens.length > 1;
  const all = (
    some
      ? pickedScreens(session)
      : session.screens.flatMap((file) => {
          const box = screenBox(session, file);
          return box ? [{ file, box }] : [];
        })
  ).filter(({ file }) => designFileKind(file) === "screen");
  if (all.length === 0) return;
  const files = new Set(session.screens);
  const versions = all.filter(({ file }) => {
    const version = versionOfFile(file);
    return version !== null && files.has(version.base);
  });
  const screens = all.filter((screen) => !versions.includes(screen));
  if (screens.length === 0) return;
  // Reading order: rows as they stand (a screen whose top is above the middle of the row so far
  // is in it), left to right.
  const byTop = screens.toSorted((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  const rows: Array<Array<{ file: string; box: Box }>> = [];
  for (const screen of byTop) {
    const row = rows.at(-1);
    const middle = row ? row[0]!.box.y + row[0]!.box.height / 2 : -Infinity;
    if (row && screen.box.y < middle) row.push(screen);
    else rows.push([screen]);
  }
  const reading = rows.flatMap((row) => row.toSorted((a, b) => a.box.x - b.box.x));
  const ordered = withCompanions([...startFirst(reading.map(({ file }) => file))]);
  const versionPlaces = versions
    .map(({ file }) => file)
    .filter((file) => readManifest(session.files.get("design.json")?.text ?? null).places[file]);
  // The whole design: its screens leave their places for rows, laid out as they show.
  if (!some) {
    session.placeScreens(new Map(), {
      glide: true,
      flow: ordered,
      unplace: versionPlaces,
      wrap: wrapThatFills(session, ordered),
    });
    // The whole design in view as it now stands, as ⇧1 shows it.
    store.getState().fit();
    return;
  }
  const boxes = new Map(screens.map(({ file, box }) => [file, box]));
  const origin = unionOf(screens.map((s) => s.box))!;
  const laid = layInRow(
    ordered.map((file) => ({
      file,
      width: boxes.get(file)!.width,
      height: boxes.get(file)!.height,
    })),
    { left: origin.x, x: origin.x, y: origin.y, height: 0 },
  );
  // Laid where they stood, the row may reach over pages not chosen (2.11): then the whole row
  // stands past those that share its height, never on them.
  const tidied = [...laid.places].map(([file, at]) => ({
    file,
    box: { ...boxes.get(file)!, ...at },
  }));
  const others = session.screens.flatMap((file) => {
    const box = boxes.has(file) ? null : screenBox(session, file);
    return box ? [box] : [];
  });
  const lies = tidied.some(({ box }) => others.some((other) => intersects(box, other)));
  const area = unionOf(tidied.map(({ box }) => box))!;
  const past = Math.max(
    ...others
      .filter((other) => other.y < area.y + area.height && area.y < other.y + other.height)
      .map((other) => other.x + other.width + SCREEN_GAP),
  );
  const by = lies ? past - area.x : 0;
  const moves = new Map(
    tidied.map(({ file, box }) => [file, roundPoint({ x: box.x + by, y: box.y })]),
  );
  session.placeScreens(moves, { glide: true, unplace: versionPlaces });
  // The screens tidied come into sight where they now stand; the rest of the view stays.
  store.getState().see(
    [...moves].map(([file, at]) => ({
      ...at,
      width: boxes.get(file)!.width,
      height: boxes.get(file)!.height,
    })),
  );
}

const roundPoint = (point: Point): Point => ({ x: Math.round(point.x), y: Math.round(point.y) });

// ── The list ───────────────────────────────────────────────────────────────────────────────────

/**
 * Hide and lock: an attribute every selected element takes, or loses when all of them have it.
 * The layers' eye and lock write the same attribute for one row.
 */
const toggled = (id: string, name: string, keys: string, attribute: string): CanvasAct => ({
  id,
  name,
  group: "Edit",
  keys,
  can: editsPicked,
  run: (store) => {
    const session = store.getState();
    const nodes = picked(session);
    const tree = nodes ? session.tree(nodes.screen) : null;
    if (!nodes || !tree) return;
    const all = nodes.nodes.every((node) => tree.nodes.get(node)?.attributes.has(attribute));
    session.edit(nodes.screen, {
      kind: "attribute",
      nodes: nodes.nodes,
      name: attribute,
      value: all ? null : "",
    });
  },
});

const alignAct = (side: Side, name: string, keys: string): CanvasAct => ({
  id: `align-${side}`,
  name,
  group: "Align",
  keys,
  can: (session) => editsPicked(session) || screensPicked(session, 2),
  run: (store) => align(store, side),
});

/** Aligns the selected texts' lines, as the Type section's presses do; the keys are a design tool's. */
const textAlignAct = (align: keyof typeof TEXT_ALIGN_NAMES, keys: string): CanvasAct => ({
  id: `text-${align}`,
  name: TEXT_ALIGN_NAMES[align],
  group: "Align",
  keys,
  can: editsPicked,
  run: (store) => {
    const nodes = picked(store.getState());
    if (nodes)
      store
        .getState()
        .edit(nodes.screen, { kind: "style", nodes: nodes.nodes, set: { "text-align": align } });
  },
});

/**
 * The selected things' type as fingers know it from every design tool (⌘B, ⇧⌘., ⌥⌘.): `set` says
 * what one of them takes, from how it is drawn and how all of them are; null leaves it.
 */
async function retype(
  store: DesignSessionStore,
  set: (look: NodeLook, all: ReadonlyArray<NodeLook>) => Record<string, string | null> | null,
  /** A look of words: written only on what shows words, itself or inside it (a box has none). */
  words = false,
) {
  const nodes = picked(store.getState());
  const tree = nodes ? store.getState().tree(nodes.screen) : null;
  if (!nodes || !tree) return;
  const shows = (id: NodeId): boolean => {
    const node = tree.nodes.get(id);
    return (
      node !== undefined &&
      ((node.text ?? "").trim() !== "" ||
        partNameOf(node.tag) !== null ||
        node.children.some(shows))
    );
  };
  const taken = words ? nodes.nodes.filter((id) => id.includes("/") || shows(id)) : nodes.nodes;
  if (taken.length === 0) return;
  const looks = await looksOf(store, nodes.screen, taken);
  const edits = looks.flatMap((look) => {
    const values = set(look, looks);
    return values === null ? [] : [{ kind: "style" as const, nodes: [look.node], set: values }];
  });
  if (edits.length > 0) store.getState().edit(nodes.screen, edits);
}

const weightOf = (look: NodeLook) => Number.parseFloat(look.style["font-weight"] ?? "400") || 400;

/**
 * A press that turns a look on for all of them, or off where all have it. Off takes the file's own
 * value away where it set one, else writes `plain` over what it inherits.
 */
const toggleAct = (
  id: string,
  name: string,
  keys: string,
  property: string,
  has: (look: NodeLook) => boolean,
  on: string,
  plain: string,
): CanvasAct => ({
  id,
  name,
  group: "Type",
  keys,
  can: editsPicked,
  run: (store) =>
    retype(
      store,
      (look, all) => {
        const off = all.every(has);
        return {
          [property]: off ? (look.declared[property] === undefined ? plain : null) : on,
        };
      },
      true,
    ),
});

const TYPE_ACTS: ReadonlyArray<CanvasAct> = [
  toggleAct("bold", "Bold", "⌘B", "font-weight", (look) => weightOf(look) >= 600, "700", "400"),
  toggleAct(
    "italic",
    "Italic",
    "⌘I",
    "font-style",
    (look) => look.style["font-style"] === "italic",
    "italic",
    "normal",
  ),
  toggleAct(
    "underline",
    "Underline",
    "⌘U",
    "text-decoration-line",
    (look) => (look.style["text-decoration-line"] ?? "").includes("underline"),
    "underline",
    "none",
  ),
  ...(
    [
      ["bigger", "Bigger text", "⇧⌘.", 1],
      ["smaller", "Smaller text", "⇧⌘,", -1],
    ] as const
  ).map(([id, name, keys, by]): CanvasAct => ({
    id,
    name,
    group: "Type",
    keys,
    can: editsPicked,
    run: (store) =>
      retype(
        store,
        (look) => {
          const size = Number.parseFloat(look.style["font-size"] ?? "");
          return Number.isFinite(size) ? { "font-size": px(Math.max(1, size + by)) } : null;
        },
        true,
      ),
  })),
  ...(
    [
      ["heavier", "Heavier text", "⌥⌘.", 100],
      ["lighter", "Lighter text", "⌥⌘,", -100],
    ] as const
  ).map(([id, name, keys, by]): CanvasAct => ({
    id,
    name,
    group: "Type",
    keys,
    can: editsPicked,
    run: (store) =>
      retype(
        store,
        (look) => ({
          "font-weight": String(
            Math.min(900, Math.max(100, Math.round(weightOf(look) / 100) * 100 + by)),
          ),
        }),
        true,
      ),
  })),
];

/**
 * A digit sets the opacity of what is selected, as in Figma: 1 is 10 %, 5 is 50 %, 0 is 100 %.
 * The keys table answers digits itself (`opacityOfKey`), so the sheet lists them once.
 */
/** How soon a second digit makes two digits one value: 2 then 5 is 25 %, as in Figma. */
const DIGITS_MS = 600;
/** Each canvas's last digit: a digit on another canvas makes no value with it. */
const lastDigits = new WeakMap<
  DesignSessionStore,
  { readonly digit: number; readonly at: number; readonly chosen: string }
>();

/** `now`: when the digit was pressed; it may be done later, in its turn (`inTurn`). */
export function setOpacity(store: DesignSessionStore, digit: number, now = performance.now()) {
  const chosen = JSON.stringify(store.getState().selection);
  const lastDigit = lastDigits.get(store);
  const first =
    lastDigit !== undefined && lastDigit.chosen === chosen && now - lastDigit.at < DIGITS_MS
      ? lastDigit.digit
      : null;
  // A second digit ends the run: 2 5 then 3 is 30 %, never 253.
  if (first === null) lastDigits.set(store, { digit, at: now, chosen });
  else lastDigits.delete(store);
  // One digit: tenths, 0 the whole (100 %); two: hundredths, 0 0 nothing at all.
  const value = first === null ? (digit === 0 ? 1 : digit / 10) : (first * 10 + digit) / 100;
  return retype(store, (look) => ({
    opacity: value === 1 ? (look.declared.opacity === undefined ? null : "1") : String(value),
  }));
}

/** The one screen selected, by its file; null for none or several. */
function oneScreen(session: DesignSession): string | null {
  const { selection } = session;
  return selection.kind === "screens" && selection.screens.length === 1
    ? (selection.screens[0] ?? null)
    : null;
}

export const CANVAS_ACTS: ReadonlyArray<CanvasAct> = [
  ...TOOL_ACTS,
  // One property by its word, as a person types it in ⌘P: its control in the column.
  {
    id: "property-colour",
    name: "Go to the colour",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit && session.selection.kind === "nodes",
    run: (store) => focusProperty(store, ["type.colour", "fill.layer"]),
  },
  {
    id: "property-size",
    name: "Go to the size",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit && session.selection.kind === "nodes",
    run: (store) => focusProperty(store, ["type.size", "position.size"]),
  },
  {
    id: "property-font",
    name: "Go to the font",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit && session.selection.kind === "nodes",
    run: (store) => focusProperty(store, ["type.font"]),
  },
  {
    id: "eyedropper",
    name: "Pick a colour from the screen",
    group: "Tools",
    keys: "I",
    can: always,
    run: (store) => void pickColour(store),
  },
  {
    id: "undo",
    name: "Undo your last change",
    group: "Edit",
    keys: "⌘Z",
    can: (session) => session.mayEdit && session.undo.some((c) => c.by === "You"),
    run: (store) => store.getState().undoChange(),
  },
  {
    id: "redo",
    name: "Redo",
    group: "Edit",
    keys: "⇧⌘Z",
    can: (session) => session.mayEdit && session.redo.length > 0,
    run: (store) => store.getState().redoChange(),
  },
  {
    // Elements stand twice in their parent; screens get copies of their own, named so.
    id: "duplicate",
    name: "Duplicate",
    group: "Edit",
    keys: "⌘D",
    can: (session) => editsPicked(session) || screensPicked(session, 1),
    run: (store) => {
      const session = store.getState();
      // Loose things chosen together are copied where they stand, as one is; pages beside.
      const loose = loosePagesChosen(session);
      if (loose !== null && loose.length > 1) {
        copyScreens(store, loose, (_, place) => place);
        return;
      }
      if (session.selection.kind === "screens") {
        copyScreens(store, session.selection.screens);
        return;
      }
      return duplicateNodes(store);
    },
  },
  {
    id: "delete",
    name: "Delete",
    group: "Edit",
    keys: "⌫",
    can: (session) => editsPicked(session) || screensPicked(session, 1),
    run: (store) => {
      const session = store.getState();
      const nodes = carriedPicked(session);
      // Loose things go with their pages: no empty paper stays.
      const loose = loosePagesChosen(session);
      if (loose !== null) session.removeFiles(loose);
      else if (nodes) session.edit(nodes.screen, { kind: "remove", nodes: nodes.nodes });
      else if (session.selection.kind === "screens") {
        const screens = session.selection.screens;
        // A component in use goes as its menu deletes it: each use keeps what it shows.
        const parts = screens.flatMap((file) => {
          const text = session.files.get(file)?.text;
          return designFileKind(file) === "part" && text !== undefined
            ? [readPart(file, text)]
            : [];
        });
        const uses = parts.reduce(
          (sum, part) => sum + usesOf(part, session.files).reduce((all, use) => all + use.count, 0),
          0,
        );
        if (parts.length > 0) {
          for (const part of parts) session.closePart(part.file);
          session.changeDesign({
            files: parts.flatMap((part) => deletedComponent(part, store.getState().files)),
          });
          const done = parts.every((part) => !store.getState().files.has(part.file));
          if (done && uses > 0) {
            session.say(
              `${parts.length === 1 ? partWords(parts[0]!.name) : countWords(parts.length, "component")} deleted: ${countWords(uses, "use")} ${oneOrMany(uses, "keeps", "keep")} what ${oneOrMany(uses, "it shows", "they show")}, as plain elements.`,
            );
          }
        }
        const rest = screens.filter((file) => designFileKind(file) !== "part");
        if (rest.length > 0) session.removeFiles(rest);
      }
    },
  },
  toggled("hide", "Hide or show", "⇧⌘H", "hidden"),
  toggled("lock", "Lock or unlock", "⇧⌘L", "data-locked"),
  {
    id: "rename",
    name: "Rename",
    group: "Edit",
    keys: "⌘R",
    can: (session) =>
      session.mayEdit &&
      ((session.selection.kind === "nodes" && session.selection.nodes.length === 1) ||
        (session.selection.kind === "screens" && session.selection.screens.length === 1)),
    run: (store) => renameSelected(store),
  },
  {
    id: "group",
    name: "Group",
    group: "Edit",
    keys: "⌘G",
    can: editsPicked,
    run: (store) => wrapSelection(store, "group"),
  },
  {
    id: "ungroup",
    name: "Ungroup",
    group: "Edit",
    keys: "⇧⌘G",
    can: (session) =>
      editsPicked(session) && (joinSelectedOf(session) !== null || ungroupable(session)),
    // On a joined shape the same key separates it: the menus name it so.
    offered: (_, session) => joinSelectedOf(session) === null && ungroupable(session),
    run: (store) => {
      return joinSelectedOf(store.getState()) !== null
        ? separateJoin(store)
        : ungroupSelection(store);
    },
  },
  ...JOIN_KINDS.map((kind): CanvasAct => ({
    id: `join-${kind}`,
    name: JOIN_WORDS[kind].act,
    group: "Edit",
    keys: JOIN_KEYS[kind],
    // Shapes taken together are joined; a joined shape takes another way of joining.
    can: (session) =>
      joinableOf(session) !== null ||
      (session.mayEdit &&
        joinKindOf(joinSelectedOf(session)?.join) !== kind &&
        joinSelectedOf(session) !== null),
    run: (store) => {
      return joinableOf(store.getState()) !== null
        ? joinShapes(store, kind)
        : setJoinKind(store, kind);
    },
  })),
  {
    id: "flatten",
    name: "Flatten",
    group: "Edit",
    keys: "⌘E",
    can: (session) => session.mayEdit && joinSelectedOf(session) !== null,
    run: (store) => flattenJoin(store),
  },
  {
    id: "separate",
    name: "Separate",
    group: "Edit",
    keys: "⇧⌘G",
    can: (session) => session.mayEdit && joinSelectedOf(session) !== null,
    offered: (_, session) => joinSelectedOf(session) !== null,
    run: (store) => separateJoin(store),
  },
  {
    id: "mask-make",
    name: "Use as mask",
    group: "Edit",
    keys: "⌃⌘M",
    can: (session) => maskedOf(session) !== null,
    run: (store) => makeMask(store),
  },
  {
    id: "mask-release",
    name: "Release mask",
    group: "Edit",
    keys: "⇧⌃⌘M",
    can: (session) => maskGroupOf(session) !== null,
    run: (store) => releaseMask(store),
  },
  {
    id: "frame-selection",
    name: "Frame selection",
    words: "wrap in a frame",
    group: "Edit",
    keys: "⌥⌘G",
    can: editsPicked,
    run: (store) => wrapSelection(store, "frame"),
  },
  {
    id: "make-component",
    name: "Make component",
    group: "Edit",
    keys: "⌥⌘K",
    can: (session) =>
      session.mayEdit && session.selection.kind === "nodes" && session.selection.nodes.length === 1,
    run: (store) => makeComponent(store),
  },
  {
    id: "combine-variants",
    name: "Combine as variants",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit && selectedComponents(session).length >= 2,
    run: (store) => combineComponents(store),
  },
  {
    id: "flex-layout",
    name: "Add flex layout",
    words: "auto layout, stack, row, column",
    group: "Arrange",
    keys: "⇧A",
    can: editsPicked,
    run: (store) => addFlexLayout(store),
  },
  {
    id: "place-freely",
    name: "Place freely in its parent",
    words: "absolute position, ignore auto layout",
    group: "Arrange",
    keys: null,
    can: editsPicked,
    run: (store) => placeFreely(store),
  },
  {
    id: "back-in-flow",
    name: "Put back in its parent's flow",
    group: "Arrange",
    keys: null,
    can: editsPicked,
    run: (store) => {
      const nodes = picked(store.getState());
      if (!nodes) return;
      store.getState().edit(nodes.screen, {
        kind: "style",
        nodes: nodes.nodes,
        set: { position: null, left: null, top: null },
      });
    },
  },
  {
    id: "flip-x",
    name: "Flip horizontally",
    group: "Arrange",
    keys: "⇧H",
    can: editsPicked,
    run: (store) => flip(store, "x"),
  },
  {
    id: "flip-y",
    name: "Flip vertically",
    group: "Arrange",
    keys: "⇧V",
    can: editsPicked,
    run: (store) => flip(store, "y"),
  },
  {
    id: "forward",
    name: "Bring forward",
    group: "Arrange",
    keys: "⌘]",
    can: editsPicked,
    run: (store) => order(store, 1, false),
  },
  {
    id: "backward",
    name: "Send backward",
    group: "Arrange",
    keys: "⌘[",
    can: editsPicked,
    run: (store) => order(store, -1, false),
  },
  {
    id: "front",
    name: "Bring to front",
    group: "Arrange",
    keys: "⌥⌘]",
    can: editsPicked,
    run: (store) => order(store, 1, true),
  },
  {
    id: "back",
    name: "Send to back",
    group: "Arrange",
    keys: "⌥⌘[",
    can: editsPicked,
    run: (store) => order(store, -1, true),
  },
  alignAct("left", ALIGN_NAMES_BY_SIDE.left, "⌥A"),
  alignAct("center", ALIGN_NAMES_BY_SIDE.center, "⌥H"),
  alignAct("right", ALIGN_NAMES_BY_SIDE.right, "⌥D"),
  alignAct("top", ALIGN_NAMES_BY_SIDE.top, "⌥W"),
  alignAct("middle", ALIGN_NAMES_BY_SIDE.middle, "⌥V"),
  alignAct("bottom", ALIGN_NAMES_BY_SIDE.bottom, "⌥S"),
  ...TYPE_ACTS,
  textAlignAct("left", "⌥⌘L"),
  textAlignAct("center", "⌥⌘T"),
  textAlignAct("right", "⌥⌘R"),
  textAlignAct("justify", "⌥⌘J"),
  {
    id: "distribute-x",
    name: "Spread evenly across",
    words: "distribute horizontal spacing",
    group: "Align",
    keys: "⌃⌥H",
    can: (session) => screensPicked(session, 3) || nodesPicked(session, 3),
    run: (store) => distribute(store, "x"),
  },
  {
    id: "distribute-y",
    name: "Spread evenly down",
    words: "distribute vertical spacing",
    group: "Align",
    keys: "⌃⌥V",
    can: (session) => screensPicked(session, 3) || nodesPicked(session, 3),
    run: (store) => distribute(store, "y"),
  },
  {
    id: "copy-style",
    name: "Copy style",
    group: "Edit",
    keys: "⌥⌘C",
    can: (session) => picked(session)?.nodes.length === 1,
    run: (store) => copyStyle(store),
  },
  {
    id: "paste-style",
    name: "Paste style",
    group: "Edit",
    keys: "⌥⌘V",
    can: (session) => editsPicked(session) && copiedStyle !== null,
    run: (store) => pasteStyle(store),
  },
  {
    id: "open-file",
    name: "Open its file",
    group: "Pages",
    keys: null,
    can: (session) => oneScreen(session) !== null,
    offered: (host) => host.openFile !== undefined,
    run: (store, host) => {
      const file = oneScreen(store.getState());
      if (file !== null) host.openFile?.(file);
    },
  },
  {
    id: "copy-link",
    name: "Copy link",
    group: "Pages",
    keys: null,
    can: (session) => oneScreen(session) !== null,
    offered: (host) => host.copyLink !== undefined,
    run: (store, host) => {
      const file = oneScreen(store.getState());
      if (file !== null) host.copyLink?.(file);
    },
  },
  {
    id: "design-bring-file",
    name: "Bring in a file",
    words: "figma pen.dev import open fig pen",
    group: "Pages",
    keys: null,
    can: (session) => session.mayEdit,
    // Where the app opens the design: never on one handed on.
    offered: (host) => host.designAct !== undefined,
    run: (store) => void import("../io/fileIn").then((fileIn) => fileIn.chooseAndBring(store)),
  },
  {
    id: "design-rename",
    name: "Rename the design",
    group: "Pages",
    keys: null,
    can: (session) => session.mayEdit,
    offered: (host) => host.designAct !== undefined,
    run: (_store, host) => host.designAct?.("rename"),
  },
  {
    id: "design-duplicate",
    name: "Duplicate the design",
    group: "Pages",
    keys: null,
    can: (session) => session.mayEdit,
    offered: (host) => host.designAct !== undefined,
    run: (_store, host) => host.designAct?.("duplicate"),
  },
  {
    id: "design-copy",
    name: "Copy to another project",
    words: "move clone export",
    group: "Pages",
    keys: null,
    can: (session) => session.mayEdit,
    offered: (host) => host.designAct !== undefined,
    run: (_store, host) => host.designAct?.("copy"),
  },
  {
    id: "design-download",
    name: "Download the design",
    words: "export file backup save",
    group: "Export",
    keys: null,
    can: (session) => session.mayEdit,
    offered: (host) => host.designAct !== undefined,
    run: (_store, host) => host.designAct?.("download"),
  },
  {
    id: "design-delete",
    name: "Delete the design",
    group: "Pages",
    keys: null,
    can: (session) => session.mayEdit,
    offered: (host) => host.designAct !== undefined,
    run: (_store, host) => host.designAct?.("delete"),
  },
  {
    id: "tidy",
    name: "Tidy up pages",
    group: "Pages",
    keys: "⌃⌥T",
    can: (session) => session.mayEdit && session.screens.length > 1,
    run: (store) => tidyScreens(store),
  },
  {
    // An element inside an instance as its component draws it again.
    id: "reset-inner",
    name: "Reset this change",
    group: "Edit",
    keys: null,
    can: (session) => innerSetOf(session) !== null,
    run: (store) => {
      const session = store.getState();
      const set = innerSetOf(session);
      if (set) session.edit(set.screen, { kind: "remove", nodes: [set.node] });
    },
  },
  {
    // Every change the selected instances make inside them: they draw as their component again.
    id: "reset-instance",
    name: "Reset all changes",
    words: "reset instance",
    group: "Edit",
    keys: null,
    can: (session) => instanceResets(session).length > 0,
    run: (store) => {
      const session = store.getState();
      const picked = session.selection;
      if (picked.kind === "nodes") session.edit(picked.screen, instanceResets(session));
    },
  },
  {
    id: "new-screen",
    name: "New page",
    group: "Pages",
    keys: null,
    can: (session) => session.mayEdit,
    run: (store) => addScreen(store),
  },
  {
    id: "new-page",
    name: "New canvas",
    group: "Pages",
    keys: null,
    can: (session) => session.mayEdit,
    // The selected screens go onto it; else it starts empty.
    run: (store) => {
      const session = store.getState();
      const screens = session.selection.kind === "screens" ? session.selection.screens : [];
      session.moveToPage(screens, nextPageName(session.manifest.pages));
    },
  },
  {
    id: "select-all",
    name: "Select all",
    group: "Edit",
    keys: "⌘A",
    can: always,
    run: (store) => selectAll(store),
  },
  {
    id: "ask",
    name: "Ask the Mate about this",
    group: "Edit",
    keys: "⌘K",
    can: always,
    run: (_store, host) => host.ask?.(),
  },
  {
    id: "versions-next",
    name: "Draw your next ask in versions",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit,
    run: (_store, host) => host.ask?.(versionsOfNextAsk({ count: 3, kind: "layout" })),
  },
  {
    id: "screens-split",
    name: "Draw your next ask with an agent per page",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit,
    run: (_store, host) => host.ask?.(screensSplitAsk()),
  },
  {
    id: "ask-notes",
    name: "Ask about the open notes",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit && session.manifest.notes.some((note) => !note.done),
    run: (store, host) =>
      host.ask?.(openNotesAsk(store.getState().manifest.notes), {
        design: store.getState().path,
        at: [],
      }),
  },
  {
    id: "library-use",
    name: "Use a library…",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit,
    offered: (_host, session) => session.manifest.library === null,
    run: (store) => {
      store.getState().setColumnPage("components");
      store.getState().askLibrary(true);
    },
  },
  {
    id: "code-bring-in",
    name: "Bring in components from the app…",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit,
    offered: (host) => host.ask !== undefined,
    run: (store) => store.getState().setColumnPage("components"),
  },
  {
    id: "library-stop",
    name: "Stop using its library",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit,
    offered: (_host, session) => session.manifest.library !== null,
    run: (store) => store.getState().changeManifest((manifest) => ({ ...manifest, library: null })),
  },
  {
    id: "library-take-in",
    name: "Take this component in as its own",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit && takeable(session) !== null,
    offered: (_host, session) => session.manifest.library !== null,
    run: (store) => takeInComponent(store),
  },
  {
    id: "library-make",
    name: "Make this design a library",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit,
    offered: (_host, session) => !session.manifest.isLibrary,
    run: (store) => setOffered(store, true),
  },
  {
    id: "library-unmake",
    name: "Stop offering it as a library",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit,
    offered: (_host, session) => session.manifest.isLibrary,
    run: (store) => setOffered(store, false),
  },
  {
    id: "look-save",
    name: "Save this look as a style",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit,
    offered: (_host, session) => !session.manifest.isStyle,
    run: (store) => {
      store.getState().changeManifest((manifest) => ({ ...manifest, isStyle: true }));
      store
        .getState()
        .say(
          "Its theme and components are a style of the project now: new designs can start from it.",
        );
    },
  },
  {
    id: "look-unsave",
    name: "Stop offering this look as a style",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit,
    offered: (_host, session) => session.manifest.isStyle,
    run: (store) =>
      store.getState().changeManifest((manifest) => ({ ...manifest, isStyle: false })),
  },
  {
    id: "picture-own",
    name: "Use a photo from my computer…",
    group: "Pictures",
    keys: null,
    can: (session) => session.mayEdit && pictureTarget(session) !== null,
    run: (store) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.addEventListener("change", () => {
        const chosen = input.files?.[0];
        if (!chosen) return;
        void store
          .getState()
          .putAsset(chosen)
          .then((file) => {
            const session = store.getState();
            const nodes = picked(session);
            const tree = nodes ? session.tree(nodes.screen) : null;
            if (!nodes || !tree) return;
            const elements = nodes.nodes.flatMap((id) => {
              const node = tree.nodes.get(id);
              return node ? [node] : [];
            });
            session.edit(nodes.screen, newPictureEdits(elements, file));
          });
      });
      input.click();
    },
  },
  pictureAct("picture", "Make a picture…"),
  pictureAct("drawing", "Draw an icon or illustration…"),
  pictureAct("another", "Make another like this"),
  pictureAct("cutout", "Remove background"),
  pictureAct("wider", "Make it wider"),
  pictureAct("edit", "Change it by words…"),
  {
    id: "picture-crop",
    name: "Crop",
    group: "Pictures",
    keys: null,
    can: (session) => session.mayEdit && pictureElement(session) !== null,
    run: (store) => {
      const picture = pictureElement(store.getState());
      if (picture) startCrop(store, picture.screen, picture.node);
    },
  },
  {
    id: "picture-shapes",
    name: "Turn into shapes…",
    group: "Pictures",
    keys: null,
    can: (session) => session.mayEdit && pictureElement(session) !== null,
    run: (store) => {
      const picture = pictureElement(store.getState());
      if (picture) openVectorise(store, picture.screen, picture.node);
    },
  },
  {
    id: "picture-photo",
    name: "Edit photo",
    group: "Pictures",
    keys: null,
    can: (session) => session.mayEdit && photoInHand(session) !== null,
    run: (store) => {
      const photo = photoInHand(store.getState());
      if (photo) openPhotoEdit(store, photo.screen, photo.node);
    },
  },
  {
    id: "edit-words",
    name: "Edit the words",
    group: "Edit",
    keys: "↵",
    can: (session) => wordsOf(session) !== null,
    run: (store) => editWords(store),
  },
  {
    // A line this use of a component reads differently: what it says here, said by the component.
    id: "words-everywhere",
    name: "Change it everywhere",
    group: "Edit",
    keys: null,
    can: (session) => {
      const words = wordsOf(session);
      return words !== null && wordsChangedHere(session, words.screen, words.node);
    },
    run: (store) => {
      const words = wordsOf(store.getState());
      if (words !== null) wordsEverywhere(store, words.screen, words.node);
    },
  },
  {
    id: "go-in",
    name: "Select inside",
    group: "Edit",
    keys: "↵",
    can: always,
    run: (store) => goIn(store),
  },
  {
    id: "go-out",
    name: "Select its parent",
    group: "Edit",
    keys: "⇧↵",
    can: always,
    run: (store) => goOut(store),
  },
  {
    id: "let-go",
    name: "Select nothing",
    group: "Edit",
    keys: "⎋",
    can: always,
    run: (store) => letGo(store),
  },
  {
    id: "select-next",
    name: "Select the next beside it",
    group: "Edit",
    keys: "⇥",
    can: (session) => session.selection.kind !== "none",
    run: (store) => walk(store, 1),
  },
  {
    id: "select-previous",
    name: "Select the one before it",
    group: "Edit",
    keys: "⇧⇥",
    can: (session) => session.selection.kind !== "none",
    run: (store) => walk(store, -1),
  },
  {
    id: "commands",
    name: "Show commands",
    group: "View",
    keys: "⌘P",
    can: always,
    run: (store) => store.getState().setMenu({ kind: "commands" }),
  },
  {
    id: "shortcuts",
    name: "Keyboard shortcuts",
    group: "View",
    keys: "?",
    can: always,
    run: (store) => store.getState().setMenu({ kind: "shortcuts" }),
  },
  {
    id: "notes-on-copies",
    name: "Ask on copies for the open notes",
    group: "Edit",
    keys: null,
    can: (session) => session.mayEdit && notesOnCopies(session) !== null,
    run: (store, host) => {
      const session = store.getState();
      const prepared = notesOnCopies(session);
      if (prepared !== null) host.ask?.(prepared, { design: session.path, at: [] });
    },
  },
  // A field, a tick box, a choice, a list and a button: what a condition waits on.
  ...FIELD_KINDS.map((kind): CanvasAct => ({
    id: `field-${kind}`,
    name: FIELD_NAMES[kind],
    group: "Edit",
    keys: null,
    can: canPutField,
    run: (store) => putField(store, kind),
  })),
  {
    // The computer's picker for pictures; picked, they go in as a dropped file does.
    id: "picture",
    name: "Picture",
    group: "Edit",
    keys: "⇧⌘K",
    can: (session) => session.mayEdit && session.screens.length > 0,
    run: (store) => pickPictures(store),
  },
  {
    id: "find",
    name: "Find a layer",
    group: "View",
    keys: "⌘F",
    can: always,
    run: (_store, host) => host.find?.(),
  },
  ...ZOOM_ACTS,
  {
    id: "rulers",
    name: "Rulers",
    group: "View",
    keys: "⇧R",
    can: always,
    run: () => rulersShown.toggle(),
  },
  {
    id: "layout-guides",
    name: "Layout guides",
    group: "View",
    keys: "⌃G",
    can: always,
    run: () => layoutGuidesShown.toggle(),
  },
  {
    // Every page near the view moves, not only the one in hand (`pagesMoving`).
    id: "pages-move",
    name: "Let pages move",
    group: "View",
    keys: null,
    can: always,
    run: () => void pagesMovePreference.write(!pagesMovePreference.read()),
  },
  {
    id: "layers",
    name: "Show layers",
    group: "View",
    keys: "⌥1",
    can: always,
    // Its name says Layers: from anywhere it goes to them with the keys, as ⌥8 goes to the
    // properties; pressed again in them it closes them.
    run: (store) => {
      const state = store.getState();
      const inList = document.activeElement?.closest("[data-layers]") != null;
      if (state.layersOpen && state.columnPage === "layers" && inList) {
        state.setLayersOpen(false);
        focusCanvas(store);
        return;
      }
      showLayers(store);
    },
  },
  {
    id: "history",
    name: "Show history",
    group: "View",
    keys: "⌥4",
    can: always,
    // The fourth press of the bar, as ⌥1 is the first; open, the list has the keys.
    run: (store) => {
      const state = store.getState();
      if (state.layersOpen && state.columnPage === "history") {
        state.setLayersOpen(false);
        focusCanvas(store);
      } else state.setColumnPage("history");
    },
  },
  {
    id: "properties",
    name: "Go to the properties",
    group: "View",
    keys: "⌥8",
    can: (session) => session.selection.kind !== "none",
    run: (store) => focusProperties(store),
  },
  BRING_PAGE_ACT,
  ...PLAY_ACTS,
  ...EXPORT_ACTS,
];

export const actById = (id: string): CanvasAct | undefined => actIn(CANVAS_ACTS, id);

/** What the layers list does on a key of its own. */
export type LayersKey =
  | "down"
  | "up"
  | "open"
  | "close"
  | "open-all"
  | "close-all"
  | "menu"
  | "to-canvas";

/**
 * The layers list's own keys and presses, which no act has: with the keyboard in it the list walks
 * and opens its rows by them, and every other key is the canvas's. One table for both readers:
 * the list finds what a key does here (`layersKeyOf`), and the shortcuts sheet lists the rows. A
 * row with no `on` is a press of the pointer, said for the sheet alone.
 */
export const LAYERS_KEYS: ReadonlyArray<{
  readonly keys: string;
  readonly name: string;
  readonly on: ReadonlyArray<{
    readonly does: LayersKey;
    readonly key: string;
    /** ⌥ held or not; ⇧ only where it is named (it ranges while walking). */
    readonly alt: boolean;
    readonly shift?: boolean;
  }>;
}> = [
  {
    keys: "↑ ↓",
    name: "Walk the rows, with ⇧ a range",
    on: [
      { does: "down", key: "ArrowDown", alt: false },
      { does: "up", key: "ArrowUp", alt: false },
    ],
  },
  {
    keys: "→",
    name: "Open a row, then go into it",
    on: [{ does: "open", key: "ArrowRight", alt: false }],
  },
  {
    keys: "←",
    name: "Close a row, then go to what holds it",
    on: [{ does: "close", key: "ArrowLeft", alt: false }],
  },
  {
    keys: "⌥→ ⌥←",
    name: "Open or close everything inside",
    on: [
      { does: "open-all", key: "ArrowRight", alt: true },
      { does: "close-all", key: "ArrowLeft", alt: true },
    ],
  },
  {
    keys: "↵",
    name: "Go on at the canvas with the row selected: its keys work there",
    on: [{ does: "to-canvas", key: "Enter", alt: false, shift: false }],
  },
  {
    keys: "⇧F10",
    name: "The menu of the selected row",
    on: [
      { does: "menu", key: "F10", alt: false, shift: true },
      { does: "menu", key: "ContextMenu", alt: false },
    ],
  },
  { keys: "⌥ press", name: "On a row's arrow: everything inside too", on: [] },
  { keys: "⇧ press", name: "On a page's arrow: open it beside the others", on: [] },
  { keys: "⌥ drag", name: "Copy the rows where they are dropped", on: [] },
  { keys: "Tab", name: "While renaming: go on to the next row's name", on: [] },
];

/** What a key does in the layers list, by the table; null: it is the canvas's key. */
export function layersKeyOf(event: {
  readonly key: string;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
}): LayersKey | null {
  if (event.metaKey || event.ctrlKey) return null;
  for (const row of LAYERS_KEYS) {
    for (const on of row.on) {
      if (
        on.key === event.key &&
        on.alt === event.altKey &&
        (on.shift === undefined || on.shift === event.shiftKey)
      ) {
        return on.does;
      }
    }
  }
  return null;
}
