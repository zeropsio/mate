import type { ComponentProps } from "react";

import { ChatMainViewControl } from "~/components/zerops/MainViewControl";

import states from "./main-view.states";
import { defineFlow } from "./mount";
import { boardSwitchFixture } from "./project-board.fixtures";

const { groupId, mateProjectId, inChat, onBoard } = boardSwitchFixture;
const props: ComponentProps<typeof ChatMainViewControl> = {
  groupId,
  mateProjectId,
  chatOffered: true,
  onChange: () => {},
};
const account = onBoard.account!;

export default defineFlow(states, {
  view: ChatMainViewControl,
  frame: "conversation",
  states: {
    "all-in-chat": { kind: "evidence", props, evidence: inChat },
    "more-on-board": {
      kind: "evidence",
      props,
      evidence: { ...onBoard, account: { ...account, commits: [], arriving: account.commits } },
    },
  },
});
