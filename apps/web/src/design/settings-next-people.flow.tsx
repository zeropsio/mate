import type { ComponentProps } from "react";

import type { TeamView } from "~/components/settings/teamSettings.logic";
import { PeopleList } from "~/components/settingsNext/people/PeopleList";

import { defineFlow } from "./mount";
import states from "./settings-next-people.states";
import { teamFixtures } from "./team.fixtures";

type Props = ComponentProps<typeof PeopleList>;

const organization = { groupId: "orchard", organizationName: "Studio" };

export default defineFlow<(typeof states.states)[number], Props, TeamView["kind"]>(states, {
  view: PeopleList,
  frame: "page",
  states: {
    members: { ...organization, ...teamFixtures.default },
    admin: { ...organization, ...teamFixtures.admin },
    "read-only": { ...organization, ...teamFixtures["read-only"] },
    reading: { ...organization, ...teamFixtures.reading },
    partial: { ...organization, ...teamFixtures.partial },
    failed: { ...organization, ...teamFixtures.failed },
    refused: { ...organization, ...teamFixtures.refused },
    empty: { ...organization, ...teamFixtures.empty },
    ops: { ...organization, ...teamFixtures.ops },
    "resend-sending": { ...organization, ...teamFixtures["resend-sending"] },
    "resend-refused": { ...organization, ...teamFixtures["resend-refused"] },
    "resend-unnamed": { ...organization, ...teamFixtures["resend-unnamed"] },
  },
});
