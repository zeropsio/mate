/**
 * What a person set up on the design canvas and finds again the next time: nothing of a design
 * itself, only how they keep the tool.
 */
import * as Schema from "effect/Schema";

import { storedValue } from "~/lib/storedState";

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
