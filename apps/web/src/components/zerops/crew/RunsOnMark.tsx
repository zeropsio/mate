/** What a crewmate runs on, small, where a card lists who is at what: its agent's mark. */
import { ProviderInstanceIcon } from "~/components/chat/ProviderInstanceIcon";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type { CrewRunsOnMark } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";

/** The agent's mark; its login, model and effort on hover. */
export function RunsOnMark({ runsOn }: { readonly runsOn: CrewRunsOnMark }) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={runsOn.words}
        render={<span className="flex h-4.5 items-center" role="img" />}
      >
        <ProviderInstanceIcon
          displayName={runsOn.words}
          driverKind={runsOn.driver}
          iconClassName="size-3.5"
        />
      </TooltipTrigger>
      <TooltipPopup>{runsOn.words}</TooltipPopup>
    </Tooltip>
  );
}
