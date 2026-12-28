/**
 * Cropping a picture in place: its handles stand on the canvas while it is cropped. The picture's
 * file is not touched, so Undo takes it back and the original stays in the design.
 */
import type { NodeId } from "@t3tools/shared/design/model";
import { useSyncExternalStore } from "react";

import { sessionOf, type DesignSessionStore } from "../designSession";

// ── Cropping ─────────────────────────────────────────────────────────────────────────────────

/** The picture being cropped on each canvas: its handles stand on it until Done. */
const cropping = new WeakMap<DesignSessionStore, { screen: string; node: NodeId } | null>();
const heard = new WeakMap<DesignSessionStore, Set<() => void>>();
const tell = (store: DesignSessionStore) => {
  for (const listener of heard.get(store) ?? []) listener();
};

// Kept by the canvas's own session: the sheet starts a crop, the canvas's Escape ends it.
export function startCrop(asked: DesignSessionStore, screen: string, node: NodeId) {
  const store = sessionOf(asked);
  cropping.set(store, { screen, node });
  tell(store);
}

/** Ends the crop on this canvas; false when nothing was being cropped. */
export function endCrop(asked: DesignSessionStore): boolean {
  const store = sessionOf(asked);
  if ((cropping.get(store) ?? null) === null) return false;
  cropping.set(store, null);
  tell(store);
  return true;
}

/** Whether `node` of `screen` is being cropped on this canvas. */
export function useCropping(asked: DesignSessionStore, screen: string | null, node: NodeId | null) {
  const store = sessionOf(asked);
  const current = useSyncExternalStore(
    (listener) => {
      const set = heard.get(store) ?? new Set<() => void>();
      heard.set(store, set);
      set.add(listener);
      return () => set.delete(listener);
    },
    () => cropping.get(store) ?? null,
    () => null,
  );
  return current !== null && current.screen === screen && current.node === node;
}
