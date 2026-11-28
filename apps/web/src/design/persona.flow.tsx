import { PersonaPanelBody, type PersonaPageModel } from "~/components/persona/PersonaPanel";

import { defineFlow } from "./mount";
import { personaFixtures, type PersonaPanelProps } from "./persona.fixtures";
import states from "./persona.states";

export default defineFlow<
  (typeof states.states)[number],
  PersonaPanelProps,
  PersonaPageModel["kind"]
>(states, {
  view: PersonaPanelBody,
  frame: "panel",
  panel: { kind: "persona", mate: personaFixtures.default.mate },
  states: personaFixtures,
});
