/**
 * A line let go of the Marker: a note where it began, or where it first came over a screen, with
 * the line as its own; or one line more of the drawing whose note this person still has open. An
 * arrow is two or three lines and one note.
 */
import type { DesignNote, NodeId, Point } from "@t3tools/shared/design/model";

import { screenBox, type DesignSessionStore } from "../designSession";
import { lineFrom, placesUnder } from "./markerLines";
import { anchoredNode } from "./noteAnchor";
import { putNote, screenUnder } from "./putNote";

/** Where a note stands on its screen now: at its element where it is pinned to one. */
export async function noteStands(store: DesignSessionStore, note: DesignNote): Promise<Point> {
  const state = store.getState();
  const tree = note.screen === null ? null : state.tree(note.screen);
  const node = tree === null || note.anchor === undefined ? null : anchoredNode(tree, note.anchor);
  if (note.screen === null || note.anchor === undefined || node === null) return note;
  const box = (await (await state.wake(note.screen))?.looks([node]))?.[0]?.box;
  return box === undefined ? note : { x: box.x + note.anchor.dx, y: box.y + note.anchor.dy };
}

export async function drawMark(
  store: DesignSessionStore,
  points: ReadonlyArray<Point>,
): Promise<void> {
  const state = store.getState();
  // A loop begun just off a screen's edge is still about that screen.
  const start = points.find((point) => screenUnder(state, point) !== undefined) ?? points[0];
  if (start === undefined) return;
  const { zoom } = state.view;
  const standing = state.manifest.notes.find(
    (note) => note.id === state.openNote && note.lines !== undefined && !note.done,
  );
  if (standing === undefined) {
    await putNote(store, start, (origin) => [lineFrom(points, origin, zoom)]);
    return;
  }
  const on = standing.screen === null ? null : screenBox(state, standing.screen);
  const at = await noteStands(store, standing);
  const line = lineFrom(points, { x: at.x + (on?.x ?? 0), y: at.y + (on?.y ?? 0) }, zoom);
  const same = line.join();
  // Applied again over the saved file when it lands: a line there already is not added twice.
  store.getState().changeManifest((manifest) => ({
    ...manifest,
    notes: manifest.notes.map((note) =>
      note.id !== standing.id || note.lines?.some((each) => each.join() === same)
        ? note
        : { ...note, lines: [...(note.lines ?? []), line] },
    ),
  }));
  store.getState().setWriteNote(standing.id);
}

/** The most elements a drawing names: past it, its picture says it better. */
const NAMED = 8;

/**
 * The elements a drawing is about, the ones it takes in most first: the deepest at each place it
 * covers, never the page itself.
 */
export async function elementsUnder(
  store: DesignSessionStore,
  screen: string,
  at: Point,
  lines: NonNullable<DesignNote["lines"]>,
): Promise<ReadonlyArray<NodeId>> {
  const frame = await store.getState().wake(screen);
  if (frame === null) return [];
  const found = await Promise.all(
    placesUnder(lines).map(
      async (place) => (await frame.hit({ x: at.x + place.x, y: at.y + place.y })) ?? [],
    ),
  );
  const body = store.getState().tree(screen)?.body;
  const times = new Map<NodeId, number>();
  for (const hits of found) {
    const node = hits.at(-1)?.node;
    if (node !== undefined && node !== body) times.set(node, (times.get(node) ?? 0) + 1);
  }
  return [...times]
    .toSorted(([, one], [, other]) => other - one)
    .slice(0, NAMED)
    .map(([node]) => node);
}
