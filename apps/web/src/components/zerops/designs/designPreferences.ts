/**
 * What a person set up on the design canvas and finds again the next time: nothing of a design
 * itself, only how they keep the tool.
 */
import * as Schema from "effect/Schema";

import { storedValue } from "~/lib/storedState";

/** Whether the properties column stands at the canvas's right edge. */
export const propertiesOpenPreference = storedValue(
  "t3code:design-properties-open",
  Schema.Boolean,
  false,
);
