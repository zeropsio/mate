import { AppBarView } from "~/components/chat/appBar/AppBar";
import { useServicesNotBuiltMark } from "~/components/zerops/MateServicesNotBuilt";

import { appBarFixtures, type AppBarStageProps } from "./app-bar.fixtures";
import { defineFlow } from "./mount";
import states from "./app-bar.states";

/**
 * The header over a conversation column of the state's width: one per Mate, as `ChatHeader` keys
 * it, so a state of the same Mate drawn after another changes the header in place.
 */
function AppBarStage({ column, failed = [], ...bar }: AppBarStageProps) {
  const notBuilt = useServicesNotBuiltMark("lark", failed);
  return (
    <div className="mx-auto flex min-h-0 max-w-full flex-1 flex-col" style={{ width: column }}>
      <div className="flex h-14 items-center border-b border-foreground/8 px-3">
        <AppBarView key={bar.mate?.name} {...bar} notBuilt={notBuilt} />
      </div>
    </div>
  );
}

export default defineFlow(states, { view: AppBarStage, frame: "page", states: appBarFixtures });
