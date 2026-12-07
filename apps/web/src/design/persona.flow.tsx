import {
  PersonaSheetView,
  type PersonaSheetViewProps,
} from "~/components/persona/PersonaSheetView";

import { defineFlow } from "./mount";
import { personaFixtures } from "./persona.fixtures";
import states from "./persona.states";

export default defineFlow<(typeof states.states)[number], PersonaSheetViewProps>(states, {
  view: PersonaSheetView,
  frame: "page",
  states: personaFixtures,
});
