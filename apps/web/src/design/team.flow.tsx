import { TeamList } from "~/components/settings/TeamSettings";

import { defineFlow } from "./mount";
import { teamFixtures } from "./team.fixtures";
import states from "./team.states";

type TeamProps = Parameters<typeof TeamList>[0];

export default defineFlow<(typeof states.states)[number], TeamProps, TeamProps["view"]["kind"]>(
  states,
  { view: TeamList, frame: "page", states: teamFixtures },
);
