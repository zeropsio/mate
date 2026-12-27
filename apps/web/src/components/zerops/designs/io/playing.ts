/**
 * Whether the design is being played, and where: a prototype (`play`) goes where its presses lead,
 * a deck (`present`) steps through the slides with the keys. One canvas plays at a time; the
 * player (`Player.tsx`) shows it over the canvas, and Escape leaves it.
 */
import { useSyncExternalStore } from "react";

import {
  designFileKind,
  isStartPage,
  pagesInOrder,
  THEME_FILE,
} from "@t3tools/shared/design/format";
import { looseThingOf } from "@t3tools/shared/design/loose";
import { startPlay, type PlayState } from "@t3tools/shared/design/io/play";
import { deckOf } from "@t3tools/shared/design/io/slides";

import type { CanvasAct } from "../canvas/canvasActs";
import type { DesignSession } from "../designSession";
import { sessionPages } from "../sessionPages";
import { narrowRoom, playedSiblings } from "./played.logic";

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

/** The design's pages: its screens, never a thing lying loose on the canvas (`looseThingOf`). */
export function pagesOfDesign(session: DesignSession): ReadonlyArray<string> {
  const theme = session.files.get(THEME_FILE)?.text ?? null;
  return session.screens.filter((screen) => {
    if (designFileKind(screen) !== "screen") return false;
    const tree = session.tree(screen);
    return tree === null || looseThingOf(tree, theme) === null;
  });
}

/**
 * The design's pages as a person reads its canvas: page by page in the design's order, and on a
 * page in the one order of a design's pages (`pagesInOrder`). What the folder, the whole PDF, the
 * shared page, an export and a play follow; a thing lying loose is none of them.
 */
export function screensInOrder(session: DesignSession): ReadonlyArray<string> {
  const screens = pagesOfDesign(session);
  const pages = session.manifest.pages;
  const pageOf = (screen: string) => {
    const at = pages.findIndex((page) => page.screens.includes(screen));
    return at === -1 ? 0 : at;
  };
  const read = pagesInOrder(screens, session.places);
  return read.toSorted((a, b) => pageOf(a) - pageOf(b));
}

/**
 * The screen a play starts on: the one selected, the one an element is selected in, else the
 * design's start page wherever it stands, else the first.
 */
export function playFrom(session: DesignSession): string | null {
  const selection = session.selection;
  if (selection.kind === "nodes") return selection.screen;
  const screens = screensInOrder(session);
  if (selection.kind === "screens") {
    const first = selection.screens.find((screen) => screens.includes(screen));
    if (first) return first;
  }
  return screens.find(isStartPage) ?? screens[0] ?? null;
}

/** The deck: `design.json`'s slides, else every screen in the canvas's order. */
export function slidesOf(session: DesignSession): ReadonlyArray<string> {
  return deckOf(session.manifest.slides, screensInOrder(session));
}

/** On a phone a page drawn for a phone too is played as that page, as the phone would show it. */
export function play(session: DesignSession) {
  const screen = playFrom(session);
  if (screen === null) return;
  const phone = narrowRoom(session.viewport.width)
    ? playedSiblings(screen, session.screens, sessionPages(session)).find(
        (each) => each.device === "phone",
      )
    : undefined;
  setPlaying({ kind: "play", state: startPlay(phone?.screen ?? screen) });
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
