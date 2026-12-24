/**
 * From a press in the design's room (a design of the list, a tile under New design) its keys are
 * the design's, also while the design is still read and no canvas stands to take them: a letter
 * pressed with the focus nowhere then is nobody's, never the start of a message in the chat box.
 * The canvas, once it stands, holds its own keys (`useCanvasHands`). A page loaded fresh has had no
 * press in the room: the chat box keeps what it has.
 */
import { useEffect, type RefObject } from "react";

import { focusNowhere, takeKeys } from "~/lib/surfaceKeys";

import { designRoomOf, ofRoom } from "../canvas/canvasFocus";

export function useRoomKeys(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const room = designRoomOf(element);
    let inHand = false;
    const pressed = (event: Event) => {
      inHand = ofRoom(room, event.target);
    };
    document.addEventListener("pointerdown", pressed, true);
    document.addEventListener("focusin", pressed, true);
    // Held on the panel's own root: the room's element is the canvas's to hold its keys on.
    const giveBack = takeKeys(
      element,
      (event) =>
        focusNowhere(event.target) && !event.metaKey && !event.ctrlKey && event.key.length === 1,
      () => inHand,
    );
    return () => {
      document.removeEventListener("pointerdown", pressed, true);
      document.removeEventListener("focusin", pressed, true);
      giveBack();
    };
  }, [root]);
}
