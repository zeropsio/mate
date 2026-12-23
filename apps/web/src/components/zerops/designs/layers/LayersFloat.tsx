/**
 * The design's contents (its layers, its components, its variables) as a card under the canvas's
 * left bar while the person has them open. The screens stand still as the card comes and goes, and
 * a fit keeps to the room it leaves (`insetLeft`).
 * Dragged by its far edge it grows as wide as its names need, and is as wide the next time.
 */
import { use, useEffect, useRef, useState } from "react";

import { useResizableWidth } from "~/hooks/useResizableWidth";

import { Card } from "~/components/ui/card";

import { CARD_EDGE, CARD_TOP } from "../canvas/cards";
import { useSlide } from "../canvas/useSlide";
import { useDesignSession, useDesignSessionStore } from "../designSession";
import { HistoryStands } from "../history/HistoryCard";
import { SystemColumn } from "../system/SystemColumn";

const WIDTH = { least: 240, most: 560, first: 260 } as const;

/** `folded`: a canvas too narrow for both cards shows the inspector in its place for now. */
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
  // A page may need more than the width it was dragged to (three themes' values): it opens as
  // wide as that while the page shows, and goes back with the page.
  const [need, setNeed] = useState(0);
  const wide = Math.max(width, need);
  // The history stands over every state of the design, in this card's place and as wide as it
  // was dragged, or as the sheet at the foot: the canvas of an earlier state keeps clear of it
  // too (the design's own is told by the sheet itself).
  const history = use(HistoryStands);
  const store = useDesignSessionStore();
  useEffect(() => {
    // The screens stand still: the next fit keeps to the room that is left.
    setInsetLeft(shown ? wide + CARD_EDGE : history.card ? width + CARD_EDGE : 0);
  }, [shown, history.card, wide, width, setInsetLeft]);
  useEffect(() => {
    if (store !== history.session) store.getState().setInsetBottom(history.foot);
  }, [store, history.session, history.foot]);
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
      className="absolute flex max-w-[calc(100%-1.5rem)] flex-col"
      data-canvas-chrome
      data-layers
      inert={!shown}
      onTransitionEnd={slide.onTransitionEnd}
      ref={(element) => {
        float.current = element;
        slide.ref.current = element;
      }}
      style={{
        top: CARD_TOP,
        left: CARD_EDGE,
        maxHeight: `calc(100% - ${String(CARD_TOP + CARD_EDGE)}px)`,
        width: wide,
        ...slide.style,
      }}
    >
      <Card className="min-h-0" variant="float">
        <SystemColumn onWidth={setNeed} />
      </Card>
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
