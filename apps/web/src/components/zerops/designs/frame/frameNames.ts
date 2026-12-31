/**
 * How the canvas names elements to its page's frame. The frame draws a text of the page the canvas
 * sent it, and names its elements as that text does (`n0`, `n1`, … by their place); the canvas names
 * them as the text it shows does. Between the two an element is followed by its id, never by its
 * place: an answer of the Mate that renumbers the page moves nothing a message names.
 */
import type { NodeId, ScreenTree } from "@t3tools/shared/design/model";
import { elementOrder, readScreen } from "@t3tools/shared/design/tree";

import { followAcross } from "../ownSteps";
import type { ToFrame } from "./protocol";

/** How long a look waits for the frame to take today's text before it asks on the one it has. */
export const ANSWER_WAIT_MS = 800;

/**
 * A text of the page with the ids its elements have in it: the bytes alone name no elements, as a
 * box cut and pasted back in place leaves the same bytes with another id.
 */
export interface NamedText {
  readonly text: string;
  readonly ids: ReadonlyArray<string> | undefined;
}

/**
 * The design id of an element of a text; none where the text's ids do not name each of its
 * elements, or the element is inside an instance.
 */
export const idIn = (text: NamedText, node: NodeId): string | undefined => {
  if (text.ids === undefined || node.includes("/")) return undefined;
  const order = elementOrder(readScreen(text.text));
  if (order.length !== text.ids.length) return undefined;
  const at = order.indexOf(node);
  return at < 0 ? undefined : text.ids[at];
};

/** Whether two texts name their elements alike: the same bytes with the same ids. */
export const sameNames = (a: NamedText | undefined, b: NamedText | undefined): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.text === b.text &&
    (a.ids === b.ids ||
      (a.ids !== undefined &&
        b.ids !== undefined &&
        a.ids.length === b.ids.length &&
        a.ids.every((id, at) => b.ids![at] === id))));

export interface FrameNames {
  /** Element names of one text, named in another, by ids (`followAcross`); a gone one has none. */
  readonly rename: (
    from: NamedText | undefined,
    to: NamedText | undefined,
    nodes: ReadonlyArray<NodeId>,
  ) => ReadonlyMap<NodeId, NodeId>;
  /**
   * Runs at once when the frame has today's text, else after its morph: a look at most an answer's
   * wait later; what a hand asks (`clock` false) only once the frame has it.
   */
  readonly whenCurrent: (run: () => void, clock?: boolean) => void;
  /** Nodes named in `from` (the canvas's text now, by default), named in the page the frame shows. */
  readonly toFrame: (nodes: ReadonlyArray<NodeId>, from?: NamedText) => ReadonlyArray<NodeId>;
  /** Names in the page of `version`, as the canvas names them today. */
  readonly toNow: (version: number, nodes: ReadonlyArray<NodeId>) => ReadonlyMap<NodeId, NodeId>;
  /** A message named in the canvas's text `from`, as the page the frame shows names it. */
  readonly translated: (message: ToFrame, from?: NamedText) => ToFrame;
  /**
   * A message to the frame: a page or a sleep as it is, a press's look at once by the names of the
   * page the frame shows, anything else once the frame shows the canvas's text (`whenCurrent`),
   * named from the text it was said in, never from the one standing when it goes.
   */
  readonly send: (message: ToFrame, post: (message: ToFrame) => void) => void;
}

export function frameNames(the: {
  /** The page the canvas shows now, with its ids. */
  readonly now: () => NamedText | undefined;
  /** The page of `version` the frame was sent, with its ids; no version: the last one sent. */
  readonly sent: (version?: number) => NamedText | undefined;
  /** Whether the frame went: nothing waits for it any more. */
  readonly ended: () => boolean;
  /** Runs `run` when the frame answers next (its morph taken). */
  readonly waits: (run: () => void) => void;
  /** Runs `run` after `ms`, as the clock of a look that does not wait for ever. */
  readonly later: (run: () => void, ms: number) => void;
}): FrameNames {
  const trees = new Map<string, ScreenTree>();
  const treeOfText = (of: string): ScreenTree => {
    const known = trees.get(of);
    if (known) return known;
    const tree = readScreen(of);
    if (trees.size > 8) trees.delete(trees.keys().next().value!);
    trees.set(of, tree);
    return tree;
  };
  const rename: FrameNames["rename"] = (from, to, nodes) => {
    if (from === undefined || to === undefined || sameNames(from, to)) {
      return new Map(nodes.map((node) => [node, node]));
    }
    // An element inside an instance (`n3/n2`) follows its instance; its node in the component
    // stays as it is.
    const followed = followAcross(
      { tree: treeOfText(from.text), ids: from.ids },
      { tree: treeOfText(to.text), ids: to.ids },
      nodes.map((node) => node.split("/")[0]!),
    );
    return new Map(
      nodes.flatMap((node) => {
        const [instance, inner] = node.split("/");
        const now = followed.get(instance!);
        return now === undefined ? [] : [[node, inner === undefined ? now : `${now}/${inner}`]];
      }),
    );
  };
  const whenCurrent: FrameNames["whenCurrent"] = (run, clock = true) => {
    if (the.ended() || sameNames(the.now(), the.sent())) {
      run();
      return;
    }
    let done = false;
    const once = () => {
      if (done) return;
      done = true;
      run();
    };
    the.waits(once);
    if (clock) the.later(once, ANSWER_WAIT_MS);
  };
  const toFrame: FrameNames["toFrame"] = (nodes, from = the.now()) => {
    const map = rename(from, the.sent(), nodes);
    return nodes.flatMap((node) => map.get(node) ?? []);
  };
  const toNow: FrameNames["toNow"] = (version, nodes) =>
    rename(the.sent(version), the.now(), nodes);
  /**
   * A message named in the canvas's text `from`, as the page the frame shows names it: one that
   * waited for the frame (`whenCurrent`) is named in the text it was said in, never in the one
   * standing when it goes (an answer in between moves what it names).
   */
  const translated: FrameNames["translated"] = (message, from = the.now()) => {
    switch (message.kind) {
      case "watch":
      case "places":
        return { ...message, nodes: toFrame(message.nodes, from) };
      case "preview":
        return { ...message, nodes: toFrame(message.nodes, from) };
      case "pressed": {
        const nodes = Object.keys(message.looks);
        const named = toFrame(nodes, from);
        return {
          ...message,
          looks: Object.fromEntries(
            nodes.flatMap((node, at) =>
              named[at] === undefined ? [] : [[named[at], message.looks[node]!] as const],
            ),
          ),
        };
      }
      case "heard":
        // Words heard on an element the frame's page does not hold are laid nowhere, never on
        // the element that stands at its old place.
        return message.node === null
          ? message
          : { ...message, node: toFrame([message.node], from)[0] ?? null };
      case "arrange":
      case "carried": {
        const keys = Object.keys(message.moves);
        const map = rename(from, the.sent(), keys);
        const moves: Record<NodeId, readonly [number, number]> = {};
        for (const key of keys) {
          const named = map.get(key);
          if (named) moves[named] = message.moves[key]!;
        }
        return { ...message, moves };
      }
      case "text-edit":
        // An element the page the frame shows no longer holds is written in nowhere, never in
        // the element that stands at its old place.
        return message.node === null
          ? message
          : {
              ...message,
              node: toFrame([message.node], from)[0] ?? null,
              ...(message.twins === undefined ? {} : { twins: toFrame(message.twins, from) }),
            };
      default:
        return message;
    }
  };
  const send: FrameNames["send"] = (message, post) => {
    if (message.kind === "morph" || message.kind === "sleep") post(message);
    // A press's look goes at once, by the names of the page the frame shows: it is shown before
    // the page that holds it, never after it.
    else if (message.kind === "pressed") post(translated(message));
    else {
      const from = the.now();
      whenCurrent(() => post(translated(message, from)));
    }
  };
  return { rename, whenCurrent, toFrame, toNow, translated, send };
}
