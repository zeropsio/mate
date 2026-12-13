import {
  PersonaSheetView,
  type PersonaSheetViewProps,
} from "~/components/persona/PersonaSheetView";

import { defineFlow } from "./mount";
import { matePersonaFixtures } from "./mate-persona.fixtures";
import states from "./mate-persona.states";

export default defineFlow<(typeof states.states)[number], PersonaSheetViewProps>(states, {
  view: PersonaSheetView,
  frame: "page",
  states: matePersonaFixtures,
});
