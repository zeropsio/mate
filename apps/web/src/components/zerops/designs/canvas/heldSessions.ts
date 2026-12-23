/**
 * A design's session lives as long as its tab stands in the conversation's panel, not as long as
 * its page is mounted: going to another tab and back finds its undo, view, selection and open
 * columns as they were. Closing the tab lets it go.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { useRightPanelStore } from "~/rightPanelStore";

import type { DesignSessionStore } from "../designSession";

interface Held {
  readonly thread: string;
  readonly surface: string;
  readonly session: DesignSessionStore;
}

const held = new Map<string, Held>();
let watching: (() => void) | null = null;

const keyOf = (ref: ScopedThreadRef, path: string) => `${scopedThreadKey(ref)}\u0000${path}`;

/** Lets go of every session whose tab is gone. */
const release = () => {
  const { byThreadKey } = useRightPanelStore.getState();
  for (const [key, each] of held) {
    const surfaces = byThreadKey[each.thread]?.surfaces ?? [];
    if (!surfaces.some((surface) => surface.id === each.surface)) held.delete(key);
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

/** Keeps the design's session for as long as its tab stands. */
export function holdSession(ref: ScopedThreadRef, path: string, session: DesignSessionStore) {
  held.set(keyOf(ref, path), {
    thread: scopedThreadKey(ref),
    surface: `design:${path}`,
    session,
  });
  watching ??= useRightPanelStore.subscribe(release);
}
