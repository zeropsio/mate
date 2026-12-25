/**
 * Elements a person names to the room are named in their own text of the screen (`NodeId`: a place
 * in reading order in one revision), which this canvas may not hold yet or may hold a later one of.
 * So each name goes with its text's mark (`textMark`); this canvas finds the same elements, by
 * their ids, in the text it holds now through the texts it held lately, and shows nothing for a
 * text it never had or an element it no longer has.
 */
import type { NodeId, ScreenTree } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";

import type { DesignSessionStore } from "../designSession";
import { followAcross } from "../ownSteps";

/** How many of a screen's latest texts are kept to find a name of: one per change heard. */
const KEPT_TEXTS = 8;

let lastText = "";
let lastMark = "";

/** A short mark of a screen's text (FNV-1a): the same text, the same mark, on every canvas. */
export function textMark(text: string): string {
  if (text === lastText) return lastMark;
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  lastText = text;
  lastMark = (hash >>> 0).toString(36);
  return lastMark;
}

type Files = ReturnType<DesignSessionStore["getState"]>["files"];

/** A canvas's latest texts of each screen by their marks, kept as its files change. */
export interface TextsSeen {
  /** Keeps the texts that changed since `before`. */
  readonly keep: (files: Files, before: Files | null) => void;
  /** The elements as this canvas names them now; null when the text they were named in is not known. */
  readonly now: (
    store: DesignSessionStore,
    screen: string,
    mark: string | undefined,
    nodes: ReadonlyArray<NodeId>,
  ) => ReadonlyArray<NodeId> | null;
}

export function textsSeen(): TextsSeen {
  const seen = new Map<
    string,
    Map<string, { text: string; ids: ReadonlyArray<string> | undefined; tree?: ScreenTree }>
  >();
  return {
    keep: (files, before) => {
      for (const [screen, file] of files) {
        if (before?.get(screen) === file) continue;
        const texts =
          seen.get(screen) ??
          new Map<
            string,
            { text: string; ids: ReadonlyArray<string> | undefined; tree?: ScreenTree }
          >();
        seen.set(screen, texts);
        const mark = textMark(file.text);
        if (texts.has(mark)) continue;
        texts.set(mark, { text: file.text, ids: file.ids });
        if (texts.size > KEPT_TEXTS) texts.delete(texts.keys().next().value!);
      }
    },
    now: (store, screen, mark, nodes) => {
      const state = store.getState();
      const text = state.files.get(screen)?.text;
      if (text === undefined) return null;
      // Said without a mark (an older tab): taken as named in this text.
      if (mark === undefined || textMark(text) === mark) return nodes;
      const then = seen.get(screen)?.get(mark);
      if (then === undefined) return null;
      const tree = state.tree(screen) ?? readScreen(text);
      then.tree ??= readScreen(then.text);
      // By the elements' ids: a thing deleted names nothing, never the one that took its place.
      const followed = followAcross(
        { tree: then.tree, ids: then.ids },
        { tree, ids: state.files.get(screen)?.ids },
        nodes,
      );
      const named = nodes.flatMap((node) => followed.get(node) ?? []);
      return named.length === 0 ? null : named;
    },
  };
}
