import { PersonaPanelBody } from "~/components/persona/PersonaPanel";
import type { PersonaPageModel } from "~/components/persona/PersonaPanel.logic";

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
  panel: { visit: "persona", mate: personaFixtures.default.mate },
  states: personaFixtures,
});
