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
import { Text } from "~/components/ui/text";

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
  return (
    <CrewTryPress
      enabled={tries.enabled}
      handle={handle}
      off={tries.off}
      onPress={tries.press}
      title={title}
    />
  );
}

/** The press itself, from what the crewmate's work allows now. */
export function CrewTryPress({
  handle,
  title,
  enabled,
  off,
  onPress,
}: {
  readonly handle: string;
  readonly title: string;
  readonly enabled: boolean;
  /** Why it does nothing now (`crewTryOffWords`); `null` where it does something. */
  readonly off: string | null;
  readonly onPress: () => void;
}) {
  // Off, the reason stands in its seat, never a press that only fails.
  if (off !== null)
    return (
      <Text render={<span />} variant="description">
        {off}
      </Text>
    );
  return (
    <Button
      aria-label={`${CREW_TRY_IT_WORD}: ${title}`}
      size="sm"
      variant="ghost"
      data-crew-try-it={handle}
      disabled={!enabled}
      onClick={onPress}
    >
      {CREW_TRY_IT_WORD}
    </Button>
  );
}
