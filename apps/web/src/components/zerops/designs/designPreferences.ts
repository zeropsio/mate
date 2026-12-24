/**
 * What a person set up on the design canvas and finds again the next time: nothing of a design
 * itself, only how they keep the tool and where they left each design.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useEffect } from "react";

import { storedValue } from "~/lib/storedState";

import type { DesignSessionStore, SeenView } from "./designSession";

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

/** Whether the rulers stand along the canvas's top and left (⇧R): off until the person shows them. */
export const rulersShownPreference = storedValue(
  "t3code:design-rulers-shown",
  Schema.Boolean,
  false,
);

/** Whether the pages' guides and layout grids show (⌃G), and snap: on until the person hides them. */
export const layoutGuidesShownPreference = storedValue(
  "t3code:design-layout-guides-shown",
  Schema.Boolean,
  true,
);

const Seen = Schema.Struct({
  page: Schema.NullOr(Schema.String),
  view: Schema.Struct({ x: Schema.Finite, y: Schema.Finite, zoom: Schema.Finite }),
  viewport: Schema.Struct({ width: Schema.Finite, height: Schema.Finite }),
});

/**
 * Where the person left each design, by `viewKey`: its canvas page, the view and the window it was
 * seen in. A reload, or the design opened again later, stands there (unless none of its pages
 * does now). A view nobody moved is not kept: the design opens as it opens.
 */
const leftViews = storedValue(
  "t3code:design-views",
  Schema.Record(Schema.String, Seen),
  {} as Readonly<Record<string, SeenView>>,
);

/** About as many designs as a person moves between; the one left longest ago goes first. */
const VIEWS_KEPT = 40;

/** The name a design's view is kept under: its Mate's and its path. */
export const viewKey = (environmentId: EnvironmentId, path: string) =>
  `${environmentId}\u0000${path}`;

/** Where the person left the design; undefined where they never moved its view. */
export const leftView = (key: string): SeenView | undefined => leftViews.read()[key];

function keepView(key: string, session: DesignSessionStore): void {
  const state = session.getState();
  // Nobody moved it, or it was never laid out in a window: it opens as it opens.
  if (state.viewOwner === "canvas" || state.viewport.width === 0) return;
  const others = Object.entries(leftViews.read()).filter(([each]) => each !== key);
  leftViews.write({
    ...Object.fromEntries(others.slice(-(VIEWS_KEPT - 1))),
    [key]: { page: state.page, view: state.view, viewport: state.viewport },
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
