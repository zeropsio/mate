/**
 * The boxes a live page's picture carries inside it (`elementBoxes.ts`), read once per picture
 * through the design's own source: what pointing at the picture picks among.
 */
import type { ElementBox } from "@t3tools/shared/design/io/elementBoxes";
import { useEffect, useState } from "react";

import { useDesignSessionStore } from "../designSession";

/** A picture's boxes as read, that they could not be, or `reading` until then and for no picture. */
type BoxesRead =
  | { readonly kind: "read"; readonly boxes: ReadonlyArray<ElementBox> }
  | { readonly kind: "unread" }
  | { readonly kind: "reading" };

export function usePictureBoxes(file: string | null): BoxesRead {
  const store = useDesignSessionStore();
  const [read, setRead] = useState<{ readonly file: string; readonly boxes: BoxesRead } | null>(
    null,
  );
  useEffect(() => {
    if (file === null) return;
    let live = true;
    void store
      .getState()
      .pictureBoxes(file)
      .catch((): BoxesRead => ({ kind: "unread" }))
      .then((boxes) => {
        if (live) setRead({ file, boxes });
      });
    return () => {
      live = false;
    };
  }, [file, store]);
  return read !== null && read.file === file ? read.boxes : { kind: "reading" };
}
