/**
 * What a Mate's crews show of their pulses in its conversation, read from their own feeds: the rows
 * of the crews card, and what of the crew at work waits on the reader. Surfaces draw these answers
 * and decide nothing.
 */
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import {
  crewPulsePieces,
  crewPulseWho,
  snapshotCrewPulse,
} from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { crewNeedAct } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { useMemo } from "react";

import { useCrewRunNow } from "~/components/ask/CrewRunCard";
import type { CrewPopoverRun } from "~/components/chat/appBar/AppBarPopovers";
import { crewTaskCardOf } from "~/components/chat/conversationCards.logic";
import { panelDraws } from "~/components/zerops/panelDoors.logic";
import { openCrewView } from "~/zerops/crew/crewTab";
import { type CrewOfMate, useCrew, useCrewsOfMate } from "~/zerops/crew/useCrew";
import { environmentActivitiesAtom } from "~/zerops/mateActivityAtoms";
import { useMateReach } from "~/zerops/useMateReadOnly";

import { useShowCrewTask } from "./useShowCrewTask";

/** What of the crew at work waits on the reader, with the one press that moves it on. */
export interface CrewWait {
  readonly crewId: string;
  readonly words: string;
  readonly press: {
    readonly label: string;
    readonly disabled: boolean;
    readonly onPress: (from: HTMLElement) => void;
  } | null;
}

/**
 * What of the Mate's crew at work waits on the reader, as its run's card says it (`run`,
 * `useCrewRunNow`): the card's words for it and the card's own press (Resume, Keep going, Accept).
 * An answer written on the crew goes to its field: on the run's card (`useShowCrewTask`), else in
 * the Crew tab. `null` while nothing does, and in a colleague's Mate.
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
}): CrewWait | null {
  const { snapshot } = useCrew(environmentId);
  const reach = useMateReach(environmentId);
  const showCard = useShowCrewTask(environmentId);
  const card = run.card;
  const waits = card?.waits ?? null;
  if (card === null || waits === null || snapshot === null || !run.acts) return null;
  const { crewId } = snapshot;
  const wait = { crewId, words: waits.detail ?? waits.words };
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
 * Each of the Mate's crews' runs as the crews card and the Crew tab list them, by crew: its pieces
 * under way as its pulse says them (`crewPulsePieces`), a moving one with what its crewmate's
 * conversation says it does now and since when its turn runs; the same of everyone at work, its lead
 * between pieces among them (`now`); the pieces up next; and what a crew does or waits for
 * while no crewmate works, in its line's words. None for a crew with no pulse.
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
      const now = Object.fromEntries(
        snapshot.crewmates.flatMap(({ handle, currentThreadId }) => {
          const activity =
            currentThreadId !== null && crewPulseWho(snapshot)?.has(handle) === true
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
      const run: CrewPopoverRun = {
        pieces: (read?.pieces ?? []).map(({ why, ...piece }) => ({
          ...piece,
          words: piece.moves ? (now[piece.handle]?.words ?? null) : why,
          since: piece.moves ? (now[piece.handle]?.since ?? null) : null,
        })),
        now,
        next: read?.next ?? [],
        why: line === null || (snapshot.pulse?.who.length ?? 0) > 0 ? null : line.words,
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
