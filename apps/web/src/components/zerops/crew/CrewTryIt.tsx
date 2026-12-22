/**
 * *Try it* on a finished run's result row, beside *Review*, while its crew
 * task is ready to land: the crewmate's work tried before it lands — its own
 * app, run first while stopped, or its work shown at the Mate's dev address —
 * as its menu's *Try its work* tries it (`useCrewTry`). Nothing for a
 * crewmate with no copy of the code, nor where it would start something for a
 * viewer who may not run the crewmate (D6); held while there is nothing to
 * open yet.
 */
import { CREW_TRY_IT_WORD } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { EnvironmentId } from "@t3tools/contracts";

import { useCrewTry } from "./useCrewTry";
import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

export function CrewTryIt({
  environmentId,
  crewId,
  handle,
  title,
}: {
  readonly environmentId: EnvironmentId;
  /** The crew that seats the crewmate. */
  readonly crewId: string;
  readonly handle: string;
  /** The row's title, for the press's accessible name. */
  readonly title: string;
}) {
  const tries = useCrewTry(environmentId, crewId, handle);
  if (tries === null || !tries.offered) return null;
  const press = (
    <Button
      aria-label={`${CREW_TRY_IT_WORD}: ${title}`}
      size="sm"
      variant="ghost"
      data-crew-try-it={handle}
      disabled={!tries.enabled}
      onClick={tries.press}
    >
      {CREW_TRY_IT_WORD}
    </Button>
  );
  if (tries.off === null) return press;
  // Off, it says why beside it, never a press that only fails.
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{press}</TooltipTrigger>
      <TooltipPopup className="max-w-xs">{tries.off}</TooltipPopup>
    </Tooltip>
  );
}
