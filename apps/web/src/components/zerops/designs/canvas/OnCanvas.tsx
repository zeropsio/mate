/**
 * The one way another part puts its own marks and handles on the canvas over a screen: a gradient's
 * stops on the element they fill, a picture's crop. `<OnCanvas>` draws its children in the canvas's
 * overlay, which follows the view each frame without rendering; `worldBox` and `worldPoint`
 * (`geometry.ts`) place them on the world, `useElementBox` gives a selected element's box in its screen, and
 * `useScreenPoint` turns a pointer into that screen's own pixels for a handle being dragged.
 *
 * Marks that take a press carry `data-canvas-chrome`, so the canvas's own hands leave them alone.
 */
import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import { useCallback, useSyncExternalStore } from "react";

import type { Box, NodeId, Point } from "@t3tools/shared/design/model";

import {
  screenBox,
  sessionOf,
  useDesignSession,
  useDesignSessionStore,
  useScreenBox,
  type DesignSessionStore,
} from "../designSession";

/** Each canvas's overlay element, by its session: where `OnCanvas` draws. */
const slots = new WeakMap<
  DesignSessionStore,
  { element: HTMLElement | null; heard: Set<() => void> }
>();

/** The canvas's slot, asked from the canvas or from its side sheet (a crop's handles). */
const slotOf = (store: DesignSessionStore) => {
  const own = sessionOf(store);
  let slot = slots.get(own);
  if (!slot) {
    slot = { element: null, heard: new Set() };
    slots.set(own, slot);
  }
  return slot;
};

/** The overlay names its element here; `OnCanvas` follows it. */
export function useOverlaySlot(): (element: HTMLElement | null) => void {
  const store = useDesignSessionStore();
  return useCallback(
    (element: HTMLElement | null) => {
      const slot = slotOf(store);
      if (slot.element === element) return;
      slot.element = element;
      for (const heard of slot.heard) heard();
    },
    [store],
  );
}

/** Its children drawn in the canvas's overlay, above the screens and below the canvas's bars. */
export function OnCanvas({ children }: { readonly children: ReactNode }) {
  const store = useDesignSessionStore();
  const element = useSyncExternalStore(
    (heard) => {
      const slot = slotOf(store);
      slot.heard.add(heard);
      return () => slot.heard.delete(heard);
    },
    () => slotOf(store).element,
    () => null,
  );
  return element ? createPortal(children, element) : null;
}

/**
 * A selected element's box in the world (its screen's place added), as its frame last measured
 * it; null while unmeasured. Only selected, hovered or typed-in elements are measured.
 */
export function useElementBox(screen: string, node: NodeId): Box | null {
  const place = useScreenBox(screen);
  const box = useDesignSession((s) => s.boxes.get(screen)?.[node] ?? null);
  if (!place || !box) return null;
  return { ...box, x: box.x + place.x, y: box.y + place.y };
}

/** A pointer's place in a screen's own pixels, for a handle dragged over it. */
export function useScreenPoint(): (
  screen: string,
  pointer: { readonly clientX: number; readonly clientY: number },
) => Point | null {
  const store = useDesignSessionStore();
  return useCallback(
    (screen, pointer) => {
      const state = store.getState();
      const stage = slotOf(store).element?.parentElement;
      const place = screenBox(state, screen);
      if (!stage || !place) return null;
      const rect = stage.getBoundingClientRect();
      const { view } = state;
      return {
        x: (pointer.clientX - rect.left - view.x) / view.zoom - place.x,
        y: (pointer.clientY - rect.top - view.y) / view.zoom - place.y,
      };
    },
    [store],
  );
}
