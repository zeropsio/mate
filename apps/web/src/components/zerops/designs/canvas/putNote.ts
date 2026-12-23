/**
 * A note put down by this person: pinned to the screen under its place and to the element there,
 * opened, and taking their words at once. The note tool's press puts it where it is pressed; Enter
 * with the note tool, at the selection's corner, else the view's middle.
 */
import type { DesignNote, Point } from "@t3tools/shared/design/model";

import { screenBox, type DesignSessionState, type DesignSessionStore } from "../designSession";
import { noteAnchorAt } from "./noteAnchor";

/** The screen under a place on the canvas, the topmost where several are, and its box. */
export const screenUnder = (state: DesignSessionState, world: Point) =>
  state.screens.toReversed().flatMap((file) => {
    const box = screenBox(state, file);
    return box &&
      world.x >= box.x &&
      world.x <= box.x + box.width &&
      world.y >= box.y &&
      world.y <= box.y + box.height
      ? [{ file, box }]
      : [];
  })[0];

export async function putNote(
  store: DesignSessionStore,
  world: Point,
  /** The Marker's lines, from where the note stands: the note is a drawing, and the Marker stays. */
  drawn?: (origin: Point) => NonNullable<DesignNote["lines"]>,
): Promise<void> {
  const state = store.getState();
  const id = `note-${Date.now().toString(36)}`;
  // A note put on a screen is pinned to it, and to the element under it: it moves with them, and
  // says what it is about.
  const on = screenUnder(state, world);
  const local = {
    x: Math.round(world.x - (on?.box.x ?? 0)),
    y: Math.round(world.y - (on?.box.y ?? 0)),
  };
  if (drawn === undefined) state.setTool("move");
  state.setWriteNote(id);
  state.setOpenNote(id);
  const { person, personId } = state;
  const lines = drawn?.({ x: local.x + (on?.box.x ?? 0), y: local.y + (on?.box.y ?? 0) });
  const anchor = on === undefined ? null : await noteAnchorAt(store, on.file, local);
  // The whole note, its time too, before the change that adds it: the change is applied again when
  // it is saved, and undo takes back only the very note it added.
  const note: DesignNote = {
    id,
    text: "",
    by: person ?? "Someone",
    ...(personId === null ? {} : { who: { kind: "person", id: personId } }),
    ...(anchor === null ? {} : { anchor }),
    at: new Date().toISOString(),
    screen: on?.file ?? null,
    ...local,
    done: false,
    color: null,
    picture: null,
    ...(lines === undefined ? {} : { lines }),
    replies: [],
  };
  // Over a saved file that has it already it is not added twice.
  store
    .getState()
    .changeManifest((manifest) =>
      manifest.notes.some((each) => each.id === id)
        ? manifest
        : { ...manifest, notes: [...manifest.notes, note] },
    );
}

/** Where Enter with the note tool puts a note: at the selection's top right corner, else the view's middle. */
export function noteSpot(state: DesignSessionState): Point {
  const { selection, view, viewport } = state;
  const boxes =
    selection.kind === "nodes"
      ? selection.nodes.flatMap((node) => {
          const box = state.boxes.get(selection.screen)?.[node];
          const place = screenBox(state, selection.screen);
          return box && place ? [{ ...box, x: box.x + place.x, y: box.y + place.y }] : [];
        })
      : selection.kind === "screens"
        ? selection.screens.flatMap((screen) => screenBox(state, screen) ?? [])
        : [];
  if (boxes.length > 0) {
    const right = Math.max(...boxes.map((box) => box.x + box.width));
    const top = Math.min(...boxes.map((box) => box.y));
    // Just inside the corner, so the note is pinned to the selection and not beside it.
    return { x: right - 8 / view.zoom, y: top + 4 / view.zoom };
  }
  return {
    x: (viewport.width / 2 - view.x) / view.zoom,
    y: (viewport.height / 2 - view.y) / view.zoom,
  };
}
