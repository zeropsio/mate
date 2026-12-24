/**
 * Picture: the computer's own picker for pictures and videos (on a phone it offers the camera
 * itself); what is picked goes to the canvas's hands, which put it in as they put in a dropped file.
 */
import type { DesignSessionStore } from "../designSession";

import { stageOf } from "./canvasFocus";

/** The event the canvas's stage hears with the pictures picked (`detail`: File[]). */
export const PICTURES_PICKED = "canvas-pictures-picked";

export function pickPictures(store: DesignSessionStore) {
  const stage = stageOf(store);
  if (!stage) return;
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*,video/mp4,video/webm,video/quicktime";
  input.multiple = true;
  input.addEventListener(
    "change",
    () => {
      const files = [...(input.files ?? [])];
      if (files.length > 0)
        stage.dispatchEvent(new CustomEvent(PICTURES_PICKED, { detail: files }));
    },
    { once: true },
  );
  input.click();
}
