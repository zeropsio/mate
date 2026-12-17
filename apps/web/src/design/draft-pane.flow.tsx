import { PANE_CHANGE } from "@t3tools/client-runtime/zerops/__fixtures__/draftPane";

import { DraftPaneView } from "~/components/zerops/DraftPanel";

import { draftPaneFixtures, type DraftPaneProps } from "./draft-pane.fixtures";
import { defineFlow } from "./mount";
import states from "./draft-pane.states";

/** The pane in the conversation's side panel, where a Draft opens beside its chat. */
function DraftPaneStage({ face, wake, frameRefusal }: DraftPaneProps) {
  return (
    <div className="ms-auto flex h-dvh w-full max-w-110 min-w-0 flex-col overflow-hidden border-s border-rule">
      <DraftPaneView
        change={PANE_CHANGE}
        face={face}
        wake={wake}
        {...(frameRefusal === undefined ? {} : { frameRefusal })}
      />
    </div>
  );
}

export default defineFlow<(typeof states.states)[number], DraftPaneProps>(states, {
  view: DraftPaneStage,
  frame: "page",
  states: draftPaneFixtures,
});
