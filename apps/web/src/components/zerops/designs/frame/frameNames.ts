/**
 * How the canvas names elements to its page's frame. The frame draws a text of the page the canvas
 * sent it, and names its elements as that text does (`n0`, `n1`, … by their place); the canvas names
 * them as the text it shows does. Between the two an element is followed by its id, never by its
 * place: an answer of the Mate that renumbers the page moves nothing a message names.
 */
import type { DesignText, NodeId, ScreenTree } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";

import { followAcross } from "../ownSteps";
import type { ToFrame } from "./protocol";

/** How long a look waits for the frame to take today's text before it asks on the one it has. */
export const ANSWER_WAIT_MS = 800;

export interface FrameNames {
  /** A text of the page the canvas held, with the ids it named its elements by. */
  readonly heard: (file: Pick<DesignText, "text" | "ids"> | undefined) => void;
  /** Element names of one text, named in another, by ids (`followAcross`); a gone one has none. */
  readonly rename: (
    from: string | undefined,
    to: string | undefined,
    nodes: ReadonlyArray<NodeId>,
  ) => ReadonlyMap<NodeId, NodeId>;
  /**
   * Runs at once when the frame has today's text, else after its morph: a look at most an answer's
   * wait later; what a hand asks (`clock` false) only once the frame has it.
   */
  readonly whenCurrent: (run: () => void, clock?: boolean) => void;
  /** Nodes named in `from` (the canvas's text now, by default), named in the page the frame shows. */
  readonly toFrame: (nodes: ReadonlyArray<NodeId>, from?: string) => ReadonlyArray<NodeId>;
  /** Names in the page of `version`, as the canvas names them today. */
  readonly toNow: (version: number, nodes: ReadonlyArray<NodeId>) => ReadonlyMap<NodeId, NodeId>;
  /** A message named in the canvas's text `from`, as the page the frame shows names it. */
  readonly translated: (message: ToFrame, from?: string) => ToFrame;
  /**
   * A message to the frame: a page or a sleep as it is, a press's look at once by the names of the
   * page the frame shows, anything else once the frame shows the canvas's text (`whenCurrent`),
   * named from the text it was said in, never from the one standing when it goes.
   */
  readonly send: (message: ToFrame, post: (message: ToFrame) => void) => void;
}

export function frameNames(the: {
  /** The text of the page the canvas shows now. */
  readonly nowText: () => string | undefined;
  /** The text of the page of `version` the frame was sent; no version: the last one sent. */
  readonly sentText: (version?: number) => string | undefined;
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
  const idsOfText = new Map<string, ReadonlyArray<string> | undefined>();
  const heard: FrameNames["heard"] = (file) => {
    if (file === undefined) return;
    idsOfText.delete(file.text);
    idsOfText.set(file.text, file.ids);
    if (idsOfText.size > 16) idsOfText.delete(idsOfText.keys().next().value!);
  };
  const rename: FrameNames["rename"] = (from, to, nodes) => {
    if (from === undefined || to === undefined || from === to) {
      return new Map(nodes.map((node) => [node, node]));
    }
    // An element inside an instance (`n3/n2`) follows its instance; its node in the component
    // stays as it is.
    const followed = followAcross(
      { tree: treeOfText(from), ids: idsOfText.get(from) },
      { tree: treeOfText(to), ids: idsOfText.get(to) },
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
    if (the.ended() || the.nowText() === the.sentText()) {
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
  const toFrame: FrameNames["toFrame"] = (nodes, from = the.nowText()) => {
    const map = rename(from, the.sentText(), nodes);
    return nodes.flatMap((node) => map.get(node) ?? []);
  };
  const toNow: FrameNames["toNow"] = (version, nodes) =>
    rename(the.sentText(version), the.nowText(), nodes);
  /**
   * A message named in the canvas's text `from`, as the page the frame shows names it: one that
   * waited for the frame (`whenCurrent`) is named in the text it was said in, never in the one
   * standing when it goes (an answer in between moves what it names).
   */
  const translated: FrameNames["translated"] = (message, from = the.nowText()) => {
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
        const map = rename(from, the.sentText(), keys);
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
      const from = the.nowText();
      whenCurrent(() => post(translated(message, from)));
    }
  };
  return { heard, rename, whenCurrent, toFrame, toNow, translated, send };
}
