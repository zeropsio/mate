/**
 * Back on a touch device, while a sheet, a menu or a dialog stands open, closes that and leaves the
 * page. The iPhone app is told of an open layer and takes its own swipe for it. A browser tells of
 * Back only once it went back, so there the page goes forward again before the router hears. A layer
 * marked `data-closes-on-back` has a history entry of its own, and closes by that entry.
 */
import type { RouterHistory } from "@tanstack/react-router";

import { escapeFrom } from "~/components/ui/sheet";
import { shell } from "~/shell";

/** A layer's portal holds its parts, each marked while it is open; a closed one may stay drawn. */
const OPEN_LAYER = "[data-floating-layer] > [data-open]";

const topLayer = () => [...document.querySelectorAll<HTMLElement>(OPEN_LAYER)].at(-1);

const hasOwnEntry = (layer: HTMLElement) => layer.querySelector("[data-closes-on-back]") !== null;

/** From inside its popup: an Escape beside it closes the layer under it too. */
function close(layer: HTMLElement | undefined): void {
  if (layer !== undefined) escapeFrom(layer.querySelector<HTMLElement>("[data-open]") ?? layer);
}

/**
 * Returns the router's history, made by `create` after this listens: Chrome calls a window's
 * `popstate` listeners in the order they were added, capturing or not.
 */
export function backClosesLayer(create: () => RouterHistory): RouterHistory {
  const app = shell();
  if (app.holdBack !== undefined && app.onBack !== undefined) {
    const { holdBack } = app;
    let held = false;
    // The swipe's own press may have closed a menu already: the layer under that stays.
    let pressedOver: HTMLElement | undefined;
    window.addEventListener("pointerdown", () => (pressedOver = topLayer()), { capture: true });
    app.onBack(() => {
      const layer = topLayer();
      if (pressedOver === undefined || pressedOver === layer) close(layer);
    });
    new MutationObserver(() => {
      const open = topLayer() !== undefined;
      if (open === held) return;
      held = open;
      void holdBack(open);
    }).observe(document.body, { subtree: true, childList: true, attributeFilter: ["data-open"] });
  }

  let returning = false;
  window.addEventListener(
    "popstate",
    (event) => {
      if (returning) {
        returning = false;
        event.stopImmediatePropagation();
        close(topLayer());
        return;
      }
      const { pathname, state } = history.location;
      const layer = topLayer();
      if (
        layer === undefined ||
        event.state?.__TSR_index !== state.__TSR_index - 1 ||
        (window.location.pathname === pathname && hasOwnEntry(layer)) ||
        !window.matchMedia("(pointer: coarse)").matches
      )
        return;
      event.stopImmediatePropagation();
      returning = true;
      window.history.go(1);
    },
    { capture: true },
  );
  const history = create();
  return history;
}
