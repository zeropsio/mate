/**
 * Cropping a picture in place: its handles stand on the canvas while it is cropped. The picture's
 * file is not touched, so Undo takes it back and the original stays in the design.
 */
import type { NodeId } from "@t3tools/shared/design/model";
import { useSyncExternalStore } from "react";

import type { DesignSessionStore } from "../designSession";

// ── Cropping ─────────────────────────────────────────────────────────────────────────────────

/** The picture being cropped on each canvas: its handles stand on it until Done. */
const cropping = new WeakMap<DesignSessionStore, { screen: string; node: NodeId } | null>();
const heard = new WeakMap<DesignSessionStore, Set<() => void>>();
const tell = (store: DesignSessionStore) => {
  for (const listener of heard.get(store) ?? []) listener();
};

export function startCrop(store: DesignSessionStore, screen: string, node: NodeId) {
  cropping.set(store, { screen, node });
  tell(store);
}

/** Ends the crop on this canvas; false when nothing was being cropped. */
export function endCrop(store: DesignSessionStore): boolean {
  if ((cropping.get(store) ?? null) === null) return false;
  cropping.set(store, null);
  tell(store);
  return true;
}

/** Whether `node` of `screen` is being cropped on this canvas. */
export function useCropping(store: DesignSessionStore, screen: string | null, node: NodeId | null) {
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
