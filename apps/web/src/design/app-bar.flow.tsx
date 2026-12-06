import { AppBarView } from "~/components/chat/appBar/AppBar";

import { appBarFixtures, type AppBarStageProps } from "./app-bar.fixtures";
import { defineFlow } from "./mount";
import states from "./app-bar.states";

/** The pill over a conversation column of the state's width. */
function AppBarStage({ column, capsule, ...bar }: AppBarStageProps) {
  return (
    <div className="mx-auto flex min-h-0 flex-1 flex-col pt-3" style={{ width: column }}>
      <div className="flex justify-center">
        <AppBarView {...bar} />
      </div>
      {/* The column under the header, where the chapter's capsule is pinned. */}
      <div className="relative min-h-0 flex-1">{capsule}</div>
    </div>
  );
}

export default defineFlow(states, { view: AppBarStage, frame: "page", states: appBarFixtures });
