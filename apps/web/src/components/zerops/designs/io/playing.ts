/**
 * Whether the design is being played, and where: a prototype (`play`) goes where its presses lead,
 * a deck (`present`) steps through the slides with the keys. One canvas plays at a time; the
 * player (`Player.tsx`) shows it over the canvas, and Escape leaves it.
 */
import { useSyncExternalStore } from "react";

import { designFileKind } from "@t3tools/shared/design/format";
import { startPlay, type PlayState } from "@t3tools/shared/design/io/play";
import { deckOf } from "@t3tools/shared/design/io/slides";

import type { CanvasAct } from "../canvas/canvasActs";
import type { DesignSession } from "../designSession";

export type Playing =
  | { readonly kind: "play"; readonly state: PlayState }
  | {
      readonly kind: "present";
      readonly slides: ReadonlyArray<string>;
      readonly index: number;
      /** The presenter's own view: this slide, the next, the notes and the time. */
      readonly presenter?: boolean;
    }
  /** The slides laid out to be put in order, given notes, added and taken out. */
  | { readonly kind: "slides" };

let playing: Playing | null = null;
const listeners = new Set<() => void>();

export const readPlaying = () => playing;

export function setPlaying(next: Playing | null) {
  playing = next;
  for (const listener of listeners) listener();
}

const watch = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const usePlaying = () => useSyncExternalStore(watch, readPlaying);

/** Screens whose tops differ by less than this stand in one row of the canvas. */
const ROW = 40;

/**
 * The design's screens as a person reads its canvas: page by page in the design's order, and on a
 * page row by row from the top, each row from the left. What the folder, the whole PDF and a play
 * follow.
 */
export function screensInOrder(session: DesignSession): ReadonlyArray<string> {
  const screens = session.screens.filter((screen) => designFileKind(screen) === "screen");
  const pages = session.manifest.pages;
  const pageOf = (screen: string) => {
    const at = pages.findIndex((page) => page.screens.includes(screen));
    return at === -1 ? 0 : at;
  };
  const at = (screen: string) => session.places.get(screen) ?? { x: 0, y: 0 };
  return [...screens].sort((a, b) => {
    const page = pageOf(a) - pageOf(b);
    if (page !== 0) return page;
    const dy = at(a).y - at(b).y;
    return Math.abs(dy) >= ROW ? dy : at(a).x - at(b).x;
  });
}

/** The screen a play starts on: the one selected, the one an element is selected in, else the first. */
export function playFrom(session: DesignSession): string | null {
  const selection = session.selection;
  if (selection.kind === "nodes") return selection.screen;
  const screens = screensInOrder(session);
  if (selection.kind === "screens") {
    const first = selection.screens.find((screen) => screens.includes(screen));
    if (first) return first;
  }
  return screens[0] ?? null;
}

/** The deck: `design.json`'s slides, else every screen in the canvas's order. */
export function slidesOf(session: DesignSession): ReadonlyArray<string> {
  return deckOf(session.manifest.slides, screensInOrder(session));
}

export function play(session: DesignSession) {
  const screen = playFrom(session);
  if (screen !== null) setPlaying({ kind: "play", state: startPlay(screen) });
}

export function present(session: DesignSession) {
  const slides = slidesOf(session);
  if (slides.length === 0) return;
  const selected = session.selection.kind === "screens" ? session.selection.screens[0] : undefined;
  setPlaying({
    kind: "present",
    slides,
    index: Math.max(0, slides.indexOf(selected ?? "")),
  });
}

/** Play and Present as acts of the canvas: ⌘P, the right press on a screen, their keys. */
export const PLAY_ACTS: ReadonlyArray<CanvasAct> = [
  {
    id: "play",
    name: "Play",
    group: "View",
    keys: "⌥⌘↵",
    can: (session) => playFrom(session) !== null,
    run: (store) => play(store.getState()),
  },
  {
    id: "present",
    name: "Present",
    group: "View",
    keys: null,
    can: (session) => slidesOf(session).length > 0,
    run: (store) => present(store.getState()),
  },
  {
    id: "slides",
    name: "Arrange slides",
    group: "View",
    keys: null,
    can: (session) => slidesOf(session).length > 0,
    run: () => setPlaying({ kind: "slides" }),
  },
];
