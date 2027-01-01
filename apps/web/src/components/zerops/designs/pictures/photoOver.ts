import { focusCanvas } from "../canvas/canvasFocus";
import type { DesignSessionStore } from "../designSession";

/**
 * Lays `over` on the whole window until the returned call: what it covers is inert, so nothing
 * under it can take the keys back (the canvas does after a press in its panel), and no ⌫ meant
 * for a layer of the photo deletes the picture on the page, unseen. Then the canvas has the keys.
 */
export function layOverApp(over: HTMLElement, store: DesignSessionStore): () => void {
  const app = document.getElementById("root");
  app?.toggleAttribute("inert", true);
  over.focus({ preventScroll: true });
  return () => {
    app?.toggleAttribute("inert", false);
    focusCanvas(store);
  };
}
