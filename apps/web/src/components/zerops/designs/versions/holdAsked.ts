/**
 * What a person asked for is in view when it starts to be drawn: the screens an ask will write
 * (the versions of a screen, its phone page) are expected beside the screen they were asked of,
 * and as each one comes, the view goes out to hold it and that screen together. It only ever goes
 * out, never in, and only for screens the person asked for from here.
 */
import { useEffect } from "react";

import type { Box } from "@t3tools/shared/design/model";

import { screenBox, type DesignSession, type DesignSessionStore } from "../designSession";
import { unionOf } from "../canvas/geometry";

interface Expected {
  /** The screen they were asked of. */
  readonly around: string;
  /** The files the ask will write, still to come. */
  readonly files: Set<string>;
}

const expected = new WeakMap<DesignSessionStore, Expected>();

/** The person's ask will write `files` beside `around`: each is held in view as it comes. */
export function expectScreens(
  store: DesignSessionStore,
  around: string,
  files: ReadonlyArray<string>,
) {
  expected.set(store, { around, files: new Set(files) });
}

/** How much of a screen's top is held: where its drawing starts, not the whole of a long page. */
const HELD_TOP = 900;
/** Clear of the bars over the stage's top and bottom, and of its sides. */
const TOP_ROOM = 72;
const BOTTOM_ROOM = 112;
const SIDE_ROOM = 24;

const top = (box: Box): Box => ({ ...box, height: Math.min(box.height, HELD_TOP) });

/** Glides the view out, never in, until `boxes` stand in the free part of the stage. */
function holdInView(state: DesignSession, boxes: ReadonlyArray<Box>) {
  const box = unionOf(boxes);
  if (box === null) return;
  const { view, viewport, insetLeft, insetRight } = state;
  const left = insetLeft + SIDE_ROOM;
  const right = viewport.width - insetRight - SIDE_ROOM;
  const upper = TOP_ROOM;
  const lower = viewport.height - BOTTOM_ROOM;
  if (right <= left || lower <= upper) return;
  const shown =
    box.x * view.zoom + view.x >= left &&
    (box.x + box.width) * view.zoom + view.x <= right &&
    box.y * view.zoom + view.y >= upper &&
    (box.y + box.height) * view.zoom + view.y <= lower;
  if (shown) return;
  const zoom = Math.min(view.zoom, (right - left) / box.width, (lower - upper) / box.height);
  state.glideView({
    zoom,
    x: (left + right) / 2 - (box.x + box.width / 2) * zoom,
    y: (upper + lower) / 2 - (box.y + box.height / 2) * zoom,
  });
}

/** Holds each expected screen in view the moment it stands on the canvas. */
export function useHoldAsked(store: DesignSessionStore) {
  useEffect(
    () =>
      store.subscribe((state, before) => {
        if (state.screens === before.screens && state.heights === before.heights) return;
        const asked = expected.get(store);
        if (asked === undefined) return;
        const come = [...asked.files].filter((file) => screenBox(state, file) !== null);
        if (come.length === 0) return;
        for (const file of come) asked.files.delete(file);
        if (asked.files.size === 0) expected.delete(store);
        const boxes = [asked.around, ...come].flatMap((file) => {
          const box = screenBox(state, file);
          return box === null ? [] : [top(box)];
        });
        holdInView(state, boxes);
      }),
    [store],
  );
}
