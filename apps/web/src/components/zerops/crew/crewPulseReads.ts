/**
 * What a Mate's crews show of their pulses in its conversation, read from their own feeds: the
 * rows of the crews card. Surfaces draw these answers and decide nothing.
 */
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { crewPulsePieces, snapshotCrewPulse } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import type { EnvironmentId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { useMemo } from "react";

import type { CrewPopoverRun } from "~/components/chat/appBar/AppBarPopovers";
import { type CrewOfMate, useCrewsOfMate } from "~/zerops/crew/useCrew";
import { environmentActivitiesAtom } from "~/zerops/mateActivityAtoms";

/**
 * Each of the Mate's crews' runs as the crews card lists them under their tasks, by crew: its
 * pieces under way as its pulse says them (`crewPulsePieces`), a moving one with what its
 * crewmate's conversation says it does now and since when its turn runs; how many more are up next;
 * and a crew up next behind another in its line's words. None for a crew with no pulse.
 */
export function useCrewCardRuns(
  environmentId: EnvironmentId,
  mateName: string,
): Readonly<Record<string, CrewPopoverRun>> {
  const crews = useCrewsOfMate(environmentId);
  const activities = useAtomValue(environmentActivitiesAtom(environmentId));
  return useMemo(() => cardRuns(crews, mateName, activities), [activities, crews, mateName]);
}

function cardRuns(
  crews: ReadonlyArray<CrewOfMate>,
  mateName: string,
  activities: ReadonlyMap<string, ZeropsAgentActivity>,
): Readonly<Record<string, CrewPopoverRun>> {
  return Object.fromEntries(
    crews.flatMap(({ crewId, crew }) => {
      const snapshot = crew.snapshot;
      if (snapshot === null) return [];
      const read = crewPulsePieces({ snapshot, mateName });
      const line = snapshotCrewPulse({ snapshot, asks: null, mateName, owner: null });
      if (read === null && line === null) return [];
      const run: CrewPopoverRun = {
        pieces: (read?.pieces ?? []).map((piece) => {
          const chat = snapshot.crewmates.find(
            (mate) => mate.handle === piece.handle,
          )?.currentThreadId;
          const now = piece.moves && chat != null ? activities.get(chat) : undefined;
          return {
            taskId: piece.taskId,
            title: piece.title,
            handle: piece.handle,
            moves: piece.moves,
            words: piece.moves ? (now?.liveStep?.words ?? null) : piece.why,
            since: now === undefined ? null : (now.runSince ?? now.at),
          };
        }),
        upNext: read?.upNext ?? 0,
        after: line?.upNext === true ? line.words : null,
      };
      return [[crewId, run] as const];
    }),
  );
}
