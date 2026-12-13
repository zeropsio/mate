import { PersonaPanelBody } from "~/components/persona/PersonaPanel";
import { SettingsSubPage } from "~/components/settingsNext/SettingsSubPage";
import { Page } from "~/components/ui/page";

import states from "./mate-persona.states";
import { defineFlow } from "./mount";
import { matePersonaFixtures, type PersonaPanelProps } from "./persona.fixtures";

/** The Persona page as Mate Settings draws it: under the Mate's trail, in the page's column. */
function MateSettingsPersona(props: PersonaPanelProps) {
  return (
    <Page>
      <SettingsSubPage trail={[{ label: props.mate ?? "This Mate" }, { label: "Persona" }]}>
        <PersonaPanelBody {...props} />
      </SettingsSubPage>
    </Page>
  );
}

export default defineFlow<(typeof states.states)[number], PersonaPanelProps>(states, {
  view: MateSettingsPersona,
  frame: "page",
  states: matePersonaFixtures,
});
