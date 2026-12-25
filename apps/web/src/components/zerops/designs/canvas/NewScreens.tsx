/**
 * Pages that arrive out of view stay new until they have been in view: the corner bar names them
 * ("The roastery, new", or "2 new pages") with an arrow to where they lie, a press goes to them and
 * its × puts the word away. It stands in the bar, never over a page.
 */
import { countWords } from "@t3tools/shared/listWords";
import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, XIcon } from "lucide-react";
import { useContext, useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";

import { screenBox, useDesignSessionStore, type DesignSession } from "../designSession";
import { BarGiveWay, NEW_FOLDED } from "./barGiveWay";
import { Tip } from "./Tip";
import { newScreenMarks, type NewScreensMark } from "./newScreens.logic";

const ARROWS = {
  left: ArrowLeftIcon,
  right: ArrowRightIcon,
  top: ArrowUpIcon,
  bottom: ArrowDownIcon,
} as const;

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
  /** The pages still new: arrived since the design first showed any, not in view since. */
  const unseen = useRef(new Set<string>());
  const read = useRef<(state: DesignSession) => void>(() => {});
  useEffect(() => {
    /** The screens there when the design first showed any: none of them is new. */
    let known: Set<string> | null = null;
    read.current = (state: DesignSession) => {
      if (known === null) {
        if (state.screens.length === 0) return;
        known = new Set(state.screens);
      }
      for (const screen of state.screens) {
        if (known.has(screen)) continue;
        known.add(screen);
        unseen.current.add(screen);
      }
      const present = new Set(state.screens);
      for (const screen of unseen.current) if (!present.has(screen)) unseen.current.delete(screen);
      const { seen, marks: next } = newScreenMarks(
        [...unseen.current].flatMap((screen) => {
          const box = screenBox(state, screen);
          return box ? [{ screen, box }] : [];
        }),
        shownWorld(state),
      );
      for (const screen of seen) unseen.current.delete(screen);
      setMarks((before) => (sameMarks(before, next) ? before : next));
    };
    read.current(store.getState());
    return store.subscribe((state, previous) => {
      if (
        state.screens !== previous.screens ||
        state.places !== previous.places ||
        state.heights !== previous.heights ||
        state.view !== previous.view ||
        state.viewport !== previous.viewport ||
        state.insetLeft !== previous.insetLeft ||
        state.insetRight !== previous.insetRight
      ) {
        read.current(state);
      }
    });
  }, [store]);
  // Where the corner bars are short of room, its words go last of all: it stands as its number.
  const folded = useContext(BarGiveWay) >= NEW_FOLDED;
  if (marks.length === 0) return null;
  const screens = marks.flatMap((mark) => mark.screens);
  const Arrow = ARROWS[marks[0]!.edge];
  const words =
    screens.length === 1
      ? `${store.getState().screenName(screens[0]!)}, new`
      : countWords(screens.length, "new page");
  const goTo = () => {
    const state = store.getState();
    state.fit(
      screens.flatMap((screen) => screenBox(state, screen) ?? []),
      { upTo: 1 },
    );
  };
  const putAway = () => {
    for (const screen of screens) unseen.current.delete(screen);
    read.current(store.getState());
  };
  return (
    <>
      <Button aria-label={words} onClick={goTo} size="sm" variant="ghost">
        {folded ? `+${String(screens.length)}` : words}
        <Arrow aria-hidden />
      </Button>
      <Tip label="Put away" side="bottom">
        <Button aria-label="Put away" onClick={putAway} size="icon-sm" variant="ghost">
          <XIcon aria-hidden />
        </Button>
      </Tip>
    </>
  );
}
