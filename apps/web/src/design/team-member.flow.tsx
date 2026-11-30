import { TeamMemberPageView } from "~/components/settings/TeamMemberPage";

import { defineFlow } from "./mount";
import { teamMemberFixtures } from "./team-member.fixtures";
import states from "./team-member.states";

type MemberProps = Parameters<typeof TeamMemberPageView>[0];

export default defineFlow<
  (typeof states.states)[number],
  MemberProps,
  MemberProps["state"]["kind"]
>(states, { view: TeamMemberPageView, frame: "page", states: teamMemberFixtures });
