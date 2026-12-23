/**
 * The design's contents (its layers, its components, its variables) docked at the
 * canvas's left edge while the person has them open. The screens stand still as the column comes
 * and goes: it takes the room at the edge, and a fit keeps to the room that is left (`insetLeft`).
 * Dragged by its far edge it grows as wide as its names need, and is as wide the next time.
 */
import { useEffect, useRef } from "react";

import { useResizableWidth } from "~/hooks/useResizableWidth";

import { useSlide } from "../canvas/useSlide";
import { useDesignSession } from "../designSession";
import { SystemColumn } from "../system/SystemColumn";

const WIDTH = { least: 240, most: 560, first: 260 } as const;

/**
 * One row the height of the room, so a long list scrolls inside it; one column of the width it was
 * dragged to, so what stands in it gives way (a variable's two values) and never runs over the canvas.
 */
const ONE_CELL = {
  gridTemplateColumns: "minmax(0, 1fr)",
  gridTemplateRows: "minmax(0, 1fr)",
} as const;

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
  const slide = useSlide(shown, "left");
  if (!slide.mounted) return null;
  return (
    <div
      className="absolute inset-y-0 left-0 grid max-w-[calc(100%-1.5rem)] border-e border-rule bg-background"
      data-canvas-chrome
      data-layers
      inert={!shown}
      onTransitionEnd={slide.onTransitionEnd}
      ref={(element) => {
        float.current = element;
        slide.ref.current = element;
      }}
      style={{ ...ONE_CELL, width, ...slide.style }}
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
