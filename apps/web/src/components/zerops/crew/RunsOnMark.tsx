/** What a crewmate runs on, small, before its name where a card lists who is at what: its agent's mark. */
import { ProviderInstanceIcon } from "~/components/chat/ProviderInstanceIcon";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type { CrewRunsOnMark } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import { cn } from "~/lib/utils";

/** The agent's mark; its login, model and effort on hover. */
export function RunsOnMark({
  runsOn,
  quiet = false,
}: {
  readonly runsOn: CrewRunsOnMark;
  /** Its crewmate rests: the mark goes grey with the face and the words beside it. */
  readonly quiet?: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={runsOn.words}
        render={<span className="flex size-4 shrink-0 items-center justify-center" role="img" />}
      >
        <ProviderInstanceIcon
          displayName={runsOn.words}
          driverKind={runsOn.driver}
          iconClassName={cn("size-3", quiet && "opacity-45 grayscale")}
        />
      </TooltipTrigger>
      <TooltipPopup>{runsOn.words}</TooltipPopup>
    </Tooltip>
  );
}
