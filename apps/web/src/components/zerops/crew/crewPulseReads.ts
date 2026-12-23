/**
 * What a Mate's crews show of their pulses in its conversation, read from their own feeds: the rows
 * of the crews card, and what of the crew at work waits on the reader. Surfaces draw these answers
 * and decide nothing.
 */
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import {
  crewAtWorkNow,
  crewPulsePieces,
  snapshotCrewPulse,
} from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { crewNeedAct } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { EnvironmentId, ScopedThreadRef, ServerProvider } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { useMemo } from "react";

import { useCrewRunNow } from "~/components/ask/CrewRunCard";
import type { CrewCardRun, CrewCardWait } from "~/components/chat/appBar/CrewsCard";
import { crewTaskCardOf } from "~/components/chat/conversationCards.logic";
import { panelDraws } from "~/components/zerops/panelDoors.logic";
import { crewRunsOnMarks } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import { openCrewView } from "~/zerops/crew/crewTab";
import { type CrewOfMate, useCrew, useCrewsOfMate } from "~/zerops/crew/useCrew";
import { environmentActivitiesAtom } from "~/zerops/mateActivityAtoms";
import { useMateProviders } from "~/zerops/crew/useMateProviders";
import { useMateReach } from "~/zerops/useMateReadOnly";
import { useZeropsMateOwners } from "~/zerops/useZeropsMateOwners";

import { useShowCrewTask } from "./useShowCrewTask";

/**
 * What of the Mate's crew at work waits on the reader, as its run's card says it (`run`,
 * `useCrewRunNow`): the card's words for it and the card's own press (Resume, Keep going, Accept).
 * An answer written on the crew goes to its field: on the run's card (`useShowCrewTask`), else in
 * the Crew tab. It says whom it is about: the one who asks, everyone a limit holds, or nobody where
 * it is the run itself; a paused run asks nothing, it stands until its press (`paused`). `null`
 * while nothing waits, and in a colleague's Mate.
 */
export function useCrewWait({
  environmentId,
  threadRef,
  mateName,
  run,
}: {
  readonly environmentId: EnvironmentId;
  /** The conversation whose Crew tab an answer opens; `null` off a conversation. */
  readonly threadRef: ScopedThreadRef | null;
  readonly mateName: string;
  readonly run: ReturnType<typeof useCrewRunNow>;
}): CrewCardWait | null {
  const { snapshot } = useCrew(environmentId);
  const reach = useMateReach(environmentId);
  const showCard = useShowCrewTask(environmentId);
  const card = run.card;
  const waits = card?.waits ?? null;
  if (card === null || waits === null || snapshot === null || !run.acts) return null;
  const { crewId } = snapshot;
  const wait = {
    crewId,
    words: waits.detail ?? waits.words,
    who:
      waits.kind === "held"
        ? waits.handles
        : waits.kind === "finish" || waits.kind === "paused" || waits.face === null
          ? []
          : [waits.face],
    about: card.pieces.find((piece) => piece.id === waits.taskId)?.name ?? null,
    paused: waits.kind === "paused",
  };
  const own = card.press;
  if (own !== null)
    return {
      ...wait,
      press: {
        label: own.label,
        disabled: own.disabled || run.pressing !== null,
        onPress: (from) => run.onAct(own, from),
      },
    };
  const row = snapshot.attention.find((need) => need.id === waits.needId);
  if (card.reply === null || row === undefined) return { ...wait, press: null };
  const place = snapshot.run === null ? null : crewTaskCardOf(snapshot.run);
  if (place === null && (threadRef === null || !panelDraws({ kind: "crew" }, reach)))
    return { ...wait, press: null };
  const name =
    snapshot.crewmates.find((mate) => mate.handle === row.handle)?.displayName ?? mateName;
  return {
    ...wait,
    press: {
      label: crewNeedAct(name, { kind: "row", row: row.kind }).word,
      disabled: false,
      onPress: () => {
        if (place !== null) showCard(place);
        else if (threadRef !== null) openCrewView(threadRef, { kind: "crew", crew: crewId });
      },
    },
  };
}

/**
 * Whom a crew that waits on a person waits for, where that is not the reader (`watching`: they only
 * read along): whose Mate it is, by name; `null` for the reader's own.
 */
export function useCrewsWaitFor(projectId: string | undefined, watching: boolean): string | null {
  const ownerOf = useZeropsMateOwners();
  const owner = projectId === undefined ? undefined : ownerOf({ project: { id: projectId } });
  return watching ? (owner?.called ?? "its owner") : null;
}

/**
 * Each of the Mate's crews' runs as the crews card and the Crew tab list them, by crew: its pieces
 * under way (`crewPulsePieces`); what everyone at work does now in its conversation's words and
 * since when, its lead between pieces among them (`now`); the pieces up next; and, in its line's
 * words, what the crew does by itself or stands for while no crewmate works, or whose turn it waits
 * out; and what each crewmate runs on, as the Mate's logins name it. `owner` is whose Mate it is, where that is not the reader. None for a crew with nothing on.
 */
export function useCrewCardRuns(
  environmentId: EnvironmentId,
  mateName: string,
  owner: string | null = null,
): Readonly<Record<string, CrewCardRun>> {
  const crews = useCrewsOfMate(environmentId);
  const activities = useAtomValue(environmentActivitiesAtom(environmentId));
  const logins = useMateProviders(environmentId);
  return useMemo(
    () => cardRuns(crews, mateName, owner, activities, logins),
    [activities, crews, logins, mateName, owner],
  );
}

function cardRuns(
  crews: ReadonlyArray<CrewOfMate>,
  mateName: string,
  owner: string | null,
  activities: ReadonlyMap<string, ZeropsAgentActivity>,
  logins: ReadonlyArray<ServerProvider>,
): Readonly<Record<string, CrewCardRun>> {
  return Object.fromEntries(
    crews.flatMap(({ crewId, crew }) => {
      const snapshot = crew.snapshot;
      if (snapshot === null) return [];
      const read = crewPulsePieces({ snapshot, mateName });
      const line = snapshotCrewPulse({ snapshot, asks: null, mateName, owner });
      if (read === null && line === null) return [];
      const atWork = crewAtWorkNow(snapshot);
      const now = Object.fromEntries(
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
      const run: CrewCardRun = {
        pieces: read?.pieces ?? [],
        now,
        next: read?.next ?? [],
        still:
          line === null || line.upNext || atWork.size > 0
            ? null
            : { words: line.words, moves: line.state === "works" },
        upNext: line?.upNext === true ? line.words : null,
        runsOn: crewRunsOnMarks(snapshot.crewmates, logins),
      };
      return [[crewId, run] as const];
    }),
  );
}

/**
 * A crew's run as its card in the Crew visit counts it: the one meter the menu and its card in
 * the chat draw (`useCrewRunNow`); `null` before a plan.
 */
export function useCrewRunMeter(environmentId: EnvironmentId, crewId: string) {
  return useCrewRunNow({ environmentId, crewId }).card?.meter ?? null;
}
