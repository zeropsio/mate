/**
 * The design's contents (its layers, its components, its variables) docked at the
 * canvas's left edge while the person has them open. The screens stand still as the column comes
 * and goes: it takes the room at the edge, and a fit keeps to the room that is left (`insetLeft`).
 * Dragged by its far edge it grows as wide as its names need, and is as wide the next time.
 */
import { useEffect, useRef } from "react";

import { useResizableWidth } from "~/hooks/useResizableWidth";

import { useDesignSession } from "../designSession";
import { SystemColumn } from "../system/SystemColumn";

const WIDTH = { least: 240, most: 560, first: 260 } as const;
/** The float stands 12 px from the canvas's edge and keeps 12 px clear of what a fit shows. */

/** One row the height of the room: a long list scrolls inside its card. */
const ONE_ROW = { gridTemplateRows: "minmax(0, 1fr)" } as const;

/** `folded`: a canvas too narrow for both columns shows the inspector in its place for now. */
export function LayersFloat({ folded = false }: { readonly folded?: boolean }) {
  const shown = useDesignSession((s) => s.layersOpen) && !folded;
  const setInsetLeft = useDesignSession((s) => s.setInsetLeft);
  const { width, handlers } = useResizableWidth({
    storageKey: "t3code:design-layers-width",
    defaultWidth: WIDTH.first,
    minWidth: WIDTH.least,
    maxWidth: WIDTH.most,
    edge: "right",
  });
  useEffect(() => {
    // The screens stand still: the next fit keeps to the room that is left.
    setInsetLeft(shown ? width : 0);
  }, [shown, width, setInsetLeft]);
  useEffect(() => () => setInsetLeft(0), [setInsetLeft]);
  // Opened by a key (⌥1) the list takes the keyboard from the canvas, and gives it back on closing.
  const float = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = float.current;
    const stage = element?.closest<HTMLElement>("[role=application]");
    if (!element || !stage) return;
    if (document.activeElement === stage) {
      element.querySelector<HTMLElement>("[role=tree]")?.focus({ preventScroll: true });
    }
    return () => {
      // Gone with the keyboard in it: the focus fell to the page, and the canvas takes it.
      if (document.activeElement === document.body) stage.focus({ preventScroll: true });
    };
  }, [shown]);
  if (!shown) return null;
  return (
    <div
      className="absolute inset-y-0 left-0 grid max-w-[calc(100%-1.5rem)] animate-arrive border-e border-rule bg-background motion-reduce:animate-none"
      data-canvas-chrome
      data-layers
      ref={float}
      style={{ ...ONE_ROW, width }}
    >
      <SystemColumn />
      <div
        aria-label="Width of the layers"
        aria-orientation="vertical"
        className="absolute inset-y-0 -right-1.5 w-3 cursor-col-resize touch-none"
        role="separator"
        {...handlers}
      />
    </div>
  );
}
