/**
 * What a person set up on the design canvas and finds again the next time: nothing of a design
 * itself, only how they keep the tool and where they left each design.
 */
import * as Schema from "effect/Schema";
import { useEffect } from "react";

import { storedValue, withNewest } from "~/lib/storedState";

import type { DesignSessionStore, LookedView } from "./designSession";
import { lookingAt } from "./people/RoomMarks";

/**
 * Whether the properties stand at the canvas's right edge. They do unless the person hid them:
 * the key is of the days since they stand by themselves, so an earlier "closed" that nobody chose
 * does not count.
 */
export const propertiesShownPreference = storedValue(
  "t3code:design-properties-shown",
  Schema.Boolean,
  true,
);

/**
 * Whether the layers, components and variables stand at the canvas's left edge, as the person left
 * them; null until they chose. Until then the column is closed beside the conversation and open
 * where the panel fills the window.
 */
export const layersShownPreference = storedValue(
  "t3code:design-layers-shown",
  Schema.NullOr(Schema.Boolean),
  null,
);

/**
 * Whether a new design stands on the project's design system, where one stands: chosen at the
 * start and kept for the next, on until the person turns it off.
 */
export const onSystemPreference = storedValue("t3code:design-on-system", Schema.Boolean, true);

/**
 * Whether every page near the view moves ("Let pages move"), not only the one in hand: this
 * person's own on this device, off until they turn it on.
 */
export const pagesMovePreference = storedValue("t3code:design-pages-move", Schema.Boolean, false);

/** Whether the rulers stand along the canvas's top and left (⇧R): off until the person shows them. */
export const rulersShownPreference = storedValue(
  "t3code:design-rulers-shown",
  Schema.Boolean,
  false,
);

/**
 * Whether the pages' guides and layout grids show (⌃G), and snap: off until the person shows them,
 * pulls a guide or writes a grid; a grid an agent gives its pages lies over nobody's view unasked.
 */
export const layoutGuidesShownPreference = storedValue(
  "t3code:design-layout-guides-shown",
  Schema.Boolean,
  false,
);

/**
 * The designs whose public link the person copies as opening a page playing, by Mate and path
 * (as `useKeptView`'s key): Share's choice, for the next time. Absent: its canvas.
 */
const linkPlays = storedValue(
  "t3code:design-link-plays",
  Schema.Record(Schema.String, Schema.Literal(true)),
  {},
);
/** About as many designs as a person shares; the one chosen longest ago goes first. */
const LINK_PLAYS_KEPT = 40;

/** Whether the design's link is copied as opening playing, and the press that changes it. */
export function useLinkPlays(key: string): readonly [boolean, (plays: boolean) => void] {
  const [held, setHeld] = linkPlays.useValue();
  const choose = (plays: boolean) =>
    setHeld((was) => {
      const { [key]: _was, ...others } = was;
      return plays ? withNewest(was, key, true, LINK_PLAYS_KEPT) : others;
    });
  return [held[key] === true, choose];
}

const Seen = Schema.Struct({
  page: Schema.NullOr(Schema.String),
  look: Schema.Struct({ s: Schema.String, x: Schema.Finite, y: Schema.Finite, z: Schema.Finite }),
  view: Schema.optionalKey(
    Schema.Struct({ x: Schema.Finite, y: Schema.Finite, zoom: Schema.Finite }),
  ),
});

/**
 * Where the person left each design, by its Mate's and its path: its canvas page, and the page in
 * the middle of their room with the point in it and the zoom (`LookedView`). A reload, or the
 * design opened again later, stands there, unless that page is gone. The view the canvas opened at
 * is kept too, untouched or not: what was seen last stands again, never a fit made anew as the
 * pages' heights come in.
 */
const leftViews = storedValue(
  "t3code:design-views",
  Schema.Record(Schema.String, Seen),
  {} as Readonly<Record<string, LookedView>>,
);

/** About as many designs as a person moves between; the one left longest ago goes first. */
const VIEWS_KEPT = 40;

/** Where the person left the design; undefined where they never moved its view. */
export const leftView = (key: string): LookedView | undefined => leftViews.read()[key];

function keepView(key: string, session: DesignSessionStore): void {
  // Never laid out in a window, or left before it stood: what was kept before stays.
  const { viewport, page, shown, view } = session.getState();
  const look = viewport.width === 0 || !shown ? null : lookingAt(session);
  if (look === null) return;
  const others = Object.entries(leftViews.read()).filter(([each]) => each !== key);
  leftViews.write({
    ...Object.fromEntries(others.slice(-(VIEWS_KEPT - 1))),
    [key]: { page, look, view: { x: view.x, y: view.y, zoom: view.zoom } },
  });
}

/** Keeps where the person leaves the design under `key`: as the page goes (a reload), or the canvas. */
export function useKeptView(key: string | undefined, session: DesignSessionStore) {
  useEffect(() => {
    if (key === undefined) return;
    const leave = () => keepView(key, session);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [key, session]);
}
