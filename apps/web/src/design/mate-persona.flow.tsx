import { PersonaPanelBody } from "~/components/persona/PersonaPanel";
import { PageTop } from "~/components/settingsNext/PageTop";
import { MatePageLink } from "~/components/settingsNext/SettingsSubPage";
import { Page, PageBody } from "~/components/ui/page";

import states from "./mate-persona.states";
import { defineFlow } from "./mount";
import { matePersonaFixtures, type PersonaPanelProps } from "./persona.fixtures";

/** The Persona page as a Mate's page below its own draws it, under its line. */
function MateSettingsPersona(props: PersonaPanelProps) {
  return (
    <Page>
      <PageBody>
        <PersonaPanelBody
          {...props}
          top={(press) => (
            <PageTop
              back={<MatePageLink groupId="design-project" mate="mate" sub="settings" />}
              name={`${props.mate ?? "This Mate"}’s persona`}
              press={press}
            />
          )}
        />
      </PageBody>
    </Page>
  );
}

export default defineFlow<(typeof states.states)[number], PersonaPanelProps>(states, {
  view: MateSettingsPersona,
  frame: "page",
  states: matePersonaFixtures,
});
