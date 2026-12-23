/**
 * While the view follows the design it holds every screen, so nothing arrives unseen. Once the
 * person has moved it, the view never moves by itself: a screen that arrives out of view is named
 * at the edge it lies past ("The roastery, new", or "2 new screens"), and a press goes to it. The
 * mark goes once the screen has been in view.
 */
import { countWords } from "@t3tools/shared/listWords";
import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";

import { Button } from "~/components/ui/button";

import { screenBox, useDesignSessionStore, type DesignSession } from "../designSession";
import { newScreenMarks, type NewScreensMark, type ViewEdge } from "./newScreens.logic";

const ARROWS = {
  left: ArrowLeftIcon,
  right: ArrowRightIcon,
  top: ArrowUpIcon,
  bottom: ArrowDownIcon,
} as const;

/** Clear of the bars along the stage's top and bottom. */
const EDGE_GAP = 16;
const BOTTOM_GAP = 80;

const sameMarks = (a: ReadonlyArray<NewScreensMark>, b: ReadonlyArray<NewScreensMark>) =>
  a.length === b.length &&
  a.every(
    (mark, index) =>
      mark.edge === b[index]!.edge && mark.screens.join("\n") === b[index]!.screens.join("\n"),
  );

/** The part of the world the stage shows, without what floats over its edges. */
const shownWorld = (state: DesignSession) => {
  const { view, viewport, insetLeft, insetRight } = state;
  const left = insetLeft;
  const right = Math.max(left + 1, viewport.width - insetRight);
  return {
    x: (left - view.x) / view.zoom,
    y: -view.y / view.zoom,
    width: (right - left) / view.zoom,
    height: viewport.height / view.zoom,
  };
};

export function NewScreens() {
  const store = useDesignSessionStore();
  const [marks, setMarks] = useState<ReadonlyArray<NewScreensMark>>([]);
  const [insets, setInsets] = useState({ left: 0, right: 0 });
  useEffect(() => {
    /** The screens there when the design first showed any: none of them is new. */
    let known: Set<string> | null = null;
    const unseen = new Set<string>();
    const read = (state: DesignSession) => {
      if (known === null) {
        if (state.screens.length === 0) return;
        known = new Set(state.screens);
      }
      for (const screen of state.screens) {
        if (known.has(screen)) continue;
        known.add(screen);
        unseen.add(screen);
      }
      const present = new Set(state.screens);
      for (const screen of unseen) if (!present.has(screen)) unseen.delete(screen);
      const { seen, marks: next } = newScreenMarks(
        [...unseen].flatMap((screen) => {
          const box = screenBox(state, screen);
          return box ? [{ screen, box }] : [];
        }),
        shownWorld(state),
      );
      for (const screen of seen) unseen.delete(screen);
      // A view that follows the design brings them in by itself.
      const shown = state.fitting ? [] : next;
      setMarks((before) => (sameMarks(before, shown) ? before : shown));
      setInsets((before) =>
        before.left === state.insetLeft && before.right === state.insetRight
          ? before
          : { left: state.insetLeft, right: state.insetRight },
      );
    };
    read(store.getState());
    return store.subscribe((state, previous) => {
      if (
        state.screens !== previous.screens ||
        state.places !== previous.places ||
        state.heights !== previous.heights ||
        state.view !== previous.view ||
        state.viewport !== previous.viewport ||
        state.fitting !== previous.fitting ||
        state.insetLeft !== previous.insetLeft ||
        state.insetRight !== previous.insetRight
      ) {
        read(state);
      }
    });
  }, [store]);
  if (marks.length === 0) return null;
  const titleOf = (screen: string) => store.getState().tree(screen)?.head.title ?? screen;
  const goTo = (screens: ReadonlyArray<string>) => {
    const state = store.getState();
    state.fit(
      screens.flatMap((screen) => screenBox(state, screen) ?? []),
      { upTo: 1 },
    );
  };
  const placeOf = (edge: ViewEdge): CSSProperties => {
    const across = `calc(${String(insets.left)}px + (100% - ${String(insets.left + insets.right)}px) / 2)`;
    if (edge === "left") return { left: insets.left + EDGE_GAP, top: "50%" };
    if (edge === "right") return { right: insets.right + EDGE_GAP, top: "50%" };
    if (edge === "top") return { top: EDGE_GAP, left: across };
    return { bottom: BOTTOM_GAP, left: across };
  };
  return (
    <>
      {marks.map(({ edge, screens }) => {
        const Arrow = ARROWS[edge];
        const words =
          screens.length === 1
            ? `${titleOf(screens[0]!)}, new`
            : countWords(screens.length, "new screen");
        return (
          <div
            className={`absolute z-10 ${edge === "left" || edge === "right" ? "-translate-y-1/2" : "-translate-x-1/2"}`}
            data-canvas-chrome
            key={edge}
            style={placeOf(edge)}
          >
            <Button onClick={() => goTo(screens)} shape="round" size="sm" variant="secondary">
              {edge === "left" || edge === "top" ? <Arrow /> : null}
              {words}
              {edge === "right" || edge === "bottom" ? <Arrow /> : null}
            </Button>
          </div>
        );
      })}
    </>
  );
}
