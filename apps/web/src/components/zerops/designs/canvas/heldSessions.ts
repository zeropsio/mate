/**
 * A design's session lives as long as its tab stands in the conversation's panel, not as long as
 * its page is mounted: going to another tab and back finds its undo, view, selection and open
 * columns as they were. Closing the tab lets it go, as its canvas going (`leave`).
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { useRightPanelStore } from "~/rightPanelStore";

import type { DesignSessionStore } from "../designSession";

interface Held {
  readonly thread: string;
  readonly surface: string;
  readonly session: DesignSessionStore;
  /** The one page standing in its canvas's view, read when a message is sent (`designInSight.ts`). */
  readonly pageInView: () => string | null;
}

const held = new Map<string, Held>();
let watching: (() => void) | null = null;

const keyOf = (ref: ScopedThreadRef, path: string) => `${scopedThreadKey(ref)}\u0000${path}`;

/** Lets go of every session whose tab is gone. */
const release = () => {
  const { byThreadKey } = useRightPanelStore.getState();
  for (const [key, each] of held) {
    const surfaces = byThreadKey[each.thread]?.surfaces ?? [];
    if (surfaces.some((surface) => surface.id === each.surface)) continue;
    held.delete(key);
    // The canvas went with its tab: its seat's mark goes, so the design's next canvas in this page
    // sends what it left unsent (drawn while its Mate was away) and shows it.
    each.session.getState().leave();
  }
  if (held.size === 0 && watching) {
    watching();
    watching = null;
  }
};

/** The session the design's tab last had, if it still stands. */
export function heldSession(ref: ScopedThreadRef, path: string): DesignSessionStore | undefined {
  return held.get(keyOf(ref, path))?.session;
}

/** The one page in view of the design's canvas, as its tab holds it; null for none or several. */
export function heldPageInView(ref: ScopedThreadRef, path: string): string | null {
  return held.get(keyOf(ref, path))?.pageInView() ?? null;
}

/** Keeps the design's session for as long as its tab stands. */
export function holdSession(
  ref: ScopedThreadRef,
  path: string,
  session: DesignSessionStore,
  pageInView: () => string | null,
) {
  held.set(keyOf(ref, path), {
    thread: scopedThreadKey(ref),
    surface: `design:${path}`,
    session,
    pageInView,
  });
  watching ??= useRightPanelStore.subscribe(release);
}
