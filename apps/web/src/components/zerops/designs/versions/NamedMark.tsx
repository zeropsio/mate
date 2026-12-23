/**
 * Marks on the canvas what a name in a reply points at while the pointer rests on the name: the
 * canvas's own hover mark, on the element or the screen.
 */
import { nodeLines } from "@t3tools/shared/design/tree";
import { useEffect } from "react";

import { useDesignSessionStore, type DesignSession } from "../designSession";
import type { PointedPlace } from "../panel/designPointing";
import { namedHover } from "./namedInReply";

/** The element a place's line starts, the outermost one; null for the screen itself. */
function nodeAt(session: DesignSession, place: PointedPlace): string | null {
  if (place.file === null || place.lines === null) return null;
  const text = session.files.get(place.file)?.text;
  const tree = session.tree(place.file);
  if (text === undefined || tree === null) return null;
  for (const id of tree.nodes.keys()) {
    if (id === tree.body) continue;
    if (nodeLines(text, tree, id)[0] === place.lines[0]) return id;
  }
  return null;
}

export function NamedMark() {
  const store = useDesignSessionStore();
  useEffect(() => {
    let marked = false;
    const mark = (place: PointedPlace | null) => {
      const state = store.getState();
      if (place === null || place.design !== state.path || place.file === null) {
        if (marked) state.setHover(null);
        marked = false;
        return;
      }
      if (!state.places.has(place.file)) return;
      const node = nodeAt(state, place);
      marked = true;
      state.setHover({
        screen: place.file,
        node,
        box: node === null ? null : (state.boxes.get(place.file)?.[node] ?? null),
      });
    };
    mark(namedHover.getState().hovered);
    const offNamed = namedHover.subscribe((state) => mark(state.hovered));
    // The element's box comes once its frame measures it.
    const offBoxes = store.subscribe((state, before) => {
      if (marked && state.boxes !== before.boxes) mark(namedHover.getState().hovered);
    });
    return () => {
      offNamed();
      offBoxes();
    };
  }, [store]);
  return null;
}
