import { AppBarView } from "~/components/chat/appBar/AppBar";

import { appBarFixtures, type AppBarStageProps } from "./app-bar.fixtures";
import { defineFlow } from "./mount";
import states from "./app-bar.states";

/**
 * The pill over a conversation column of the state's width: one per Mate, as `ChatHeader` keys it,
 * so a state of the same Mate drawn after another changes the pill in place.
 */
function AppBarStage({ column, ...bar }: AppBarStageProps) {
  return (
    <div className="mx-auto flex min-h-0 flex-1 flex-col pt-3" style={{ width: column }}>
      <div className="flex justify-center">
        <AppBarView key={bar.mate?.name} {...bar} />
      </div>
    </div>
  );
}

export default defineFlow(states, { view: AppBarStage, frame: "page", states: appBarFixtures });
