/**
 * Keeps every joined shape drawing what its parts make when somebody else's write (a Mate's, a
 * colleague's) leaves an outline its parts no longer make. A person's own change computes it in
 * the same step (`changeDesign`); after a meeting of two such changes, only a canvas whose own
 * step changed a part writes the outline anew (`ownStepIn`), everybody else's shows it.
 *
 * While a hand still stands in that screen its writer may write the file again: the true outline
 * is only shown there (the frame's preview), and written, as part of no step of its own, once the
 * hand has gone. One who may only look is shown it and writes nothing.
 *
 * Each text is read once: the answer is kept by the file's entry, which an unchanged file keeps,
 * and nothing is looked at while only the view, the pointer or the selection moves.
 */
import type { DesignText, ScreenEdit } from "@t3tools/shared/design/model";
import { useEffect } from "react";

import { useDesignSessionStore, type DesignSession } from "../designSession";
import { joinedPathNow, loadJoinedPath } from "./joinedLoader";

export function JoinedShapes() {
  const store = useDesignSessionStore();
  useEffect(() => {
    const answers = new WeakMap<DesignText, ReadonlyArray<ScreenEdit>>();
    let live = true;
    const look = (state: DesignSession) => {
      const geometry = joinedPathNow();
      for (const file of state.screens) {
        const entry = state.files.get(file);
        if (entry === undefined) continue;
        let edits = answers.get(entry);
        if (edits === undefined) {
          if (!entry.text.includes("data-join")) edits = [];
          else if (geometry === null) {
            void loadJoinedPath().then(() => live && look(store.getState()));
            continue;
          } else edits = geometry.rejoinEdits(entry.text);
          answers.set(entry, edits);
        }
        if (edits.length === 0) continue;
        const writing = state.hands.some((hand) => hand.screen === file);
        // Only the one whose own step changed a part writes the outline its parts make: it is
        // their change's, and theirs to sign (law 6); everybody else's canvas shows it.
        const tree = state.tree(file);
        const mine = (edit: ScreenEdit) => {
          const shape = edit.kind === "attribute" ? edit.nodes[0] : undefined;
          const svg = shape === undefined ? undefined : tree?.nodes.get(shape)?.parent;
          return svg !== undefined && svg !== null && state.ownStepIn(file, svg);
        };
        const ours = state.mayEdit && !writing ? edits.filter(mine) : [];
        if (ours.length > 0) state.changeDesign({ screen: { file, edits: ours }, history: false });
        const shown = edits.filter((edit) => !ours.includes(edit));
        if (shown.length === 0) continue;
        const attributes: Record<string, Record<string, string>> = {};
        for (const edit of shown) {
          if (edit.kind === "attribute" && edit.value !== null) {
            attributes[edit.nodes[0]!] = { [edit.name]: edit.value };
          }
        }
        state.frame(file)?.post({ kind: "preview", nodes: [], set: {}, attributes });
      }
    };
    look(store.getState());
    const stop = store.subscribe((state, previous) => {
      if (
        state.files === previous.files &&
        state.screens === previous.screens &&
        state.hands === previous.hands &&
        state.drawn === previous.drawn &&
        state.mayEdit === previous.mayEdit
      ) {
        return;
      }
      look(state);
    });
    return () => {
      live = false;
      stop();
    };
  }, [store]);
  return null;
}
