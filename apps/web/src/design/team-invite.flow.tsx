import { TeamInvitePageView } from "~/components/settings/TeamInvitePage";

import { defineFlow } from "./mount";
import { teamInviteFixtures } from "./team-invite.fixtures";
import states from "./team-invite.states";

type InviteProps = Parameters<typeof TeamInvitePageView>[0];

export default defineFlow<
  (typeof states.states)[number],
  InviteProps,
  InviteProps["state"]["kind"]
>(states, { view: TeamInvitePageView, frame: "page", states: teamInviteFixtures });
