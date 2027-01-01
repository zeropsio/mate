/**
 * What each crewmate at work does this moment, in its conversation's words, and since when its turn
 * runs: the crew's card in the chat, the crews' card in the app bar and every sheet of its work say
 * it from here.
 */
import { useAtomValue } from "@effect/atom-react";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { crewFacesAtWork } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import type { EnvironmentId } from "@t3tools/contracts";
import { createSharer } from "@t3tools/shared/structuralSharing";
import { useCallback, useState } from "react";

import { environmentActivitiesAtom } from "../mateActivityAtoms";
import type { CrewRead } from "./useCrew";

/** What a crewmate at work does; `null` where its conversation does not say. */
export interface CrewmateNow {
  readonly words: string | null;
  readonly since: string | null;
}

/** By handle; whoever is not at work has none. */
export type CrewmatesNow = Readonly<Record<string, CrewmateNow>>;

type CrewWork = Pick<CrewRead, "snapshot" | "view" | "current" | "relayed">;

export function crewmatesNow(
  crew: CrewWork,
  activities: ReadonlyMap<string, ZeropsAgentActivity>,
): CrewmatesNow {
  const { snapshot } = crew;
  if (snapshot === null) return {};
  const atWork = crewFacesAtWork(crew);
  return Object.fromEntries(
    snapshot.crewmates.flatMap(({ handle, currentThreadId }) => {
      const activity =
        currentThreadId !== null && atWork.has(handle)
          ? activities.get(currentThreadId)
          : undefined;
      return activity === undefined
        ? []
        : [
            [
              handle,
              {
                words: activity.liveStep?.words ?? null,
                since: activity.runSince ?? activity.at,
              },
            ] as const,
          ];
    }),
  );
}

/** The same for one crew, changed only as one of its own crewmates moves on. */
export function useCrewmatesNow(
  environmentId: EnvironmentId,
  { snapshot, view, current, relayed = null }: CrewWork,
): CrewmatesNow {
  const [share] = useState(() => createSharer<CrewmatesNow>());
  return useAtomValue(
    environmentActivitiesAtom(environmentId),
    useCallback(
      (activities) => share(crewmatesNow({ snapshot, view, current, relayed }, activities)),
      [snapshot, view, current, relayed, share],
    ),
  );
}
