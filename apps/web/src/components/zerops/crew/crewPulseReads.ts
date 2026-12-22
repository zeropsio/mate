/**
 * What a Mate's crews show of their pulses in its conversation, read from their own feeds: the
 * crew line over the composer (which line, and the press of what waits on the reader) and the rows
 * of the crews card. Surfaces draw these answers and decide nothing.
 */
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import {
  crewPulsePieces,
  mateCrewPulse,
  snapshotCrewPulse,
  type CrewPulseLine,
} from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { crewNeedAct } from "@t3tools/client-runtime/zerops/crew/phrases";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { type ReactNode, useMemo } from "react";

import { useCrewRunNow } from "~/components/ask/CrewRunCard";
import type { CrewPopoverRun } from "~/components/chat/appBar/AppBarPopovers";
import { crewTaskCardOf } from "~/components/chat/conversationCards.logic";
import { panelDraws } from "~/components/zerops/panelDoors.logic";
import { openCrewView } from "~/zerops/crew/crewTab";
import {
  type CrewOfMate,
  useCrewAtWorkId,
  useCrewFramesOfMate,
  useCrewsOfMate,
  useCrewsReading,
} from "~/zerops/crew/useCrew";
import { environmentActivitiesAtom } from "~/zerops/mateActivityAtoms";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useMateReach } from "~/zerops/useMateReadOnly";
import { useEnvironmentProjectRef } from "~/zerops/useZeropsFeeds";
import { useHqProjectPerson, zeropsMateOwnerOf } from "~/zerops/useZeropsMateOwners";
import { useZeropsMate } from "~/zerops/useZeropsMates";

import { useShowCrewTask } from "./useShowCrewTask";

/**
 * Whether the Mate's crew line is not known yet, one of its crews' feeds still unanswered: a
 * conversation opening holds its placing for it (`footReading`), so the line stands from the first
 * frame shown and never pushes the conversation after.
 */
export function useCrewLineReading(environmentId: EnvironmentId | null): boolean {
  return useCrewsReading(environmentId);
}

/** The one press at the line's end: the run card's own, or the way to where an answer is written. */
export interface CrewLinePress {
  readonly label: string;
  readonly variant: "primary" | "secondary";
  readonly disabled: boolean;
  readonly onPress: (from: HTMLElement) => void;
}

/**
 * The crew line of the Mate living in `environmentId`: its crews' lines from their own frames, one
 * picked (`mateCrewPulse`). What waits on the reader is its crew at work's run card's
 * (`useCrewRunNow`): its words for the wait (`waits.words`, what waits, never the act) and its one
 * press; an answer written on the crew goes to its field on the run's card (`useShowCrewTask`), under
 * the word every list of what waits says it with. A colleague's Mate has neither. A question this conversation's own
 * composer holds (its crewmate's turn stopped on it) is said there alone.
 */
export function useConversationCrewLine({
  environmentId,
  threadRef,
  crewmate,
  composerAsks,
}: {
  readonly environmentId: EnvironmentId;
  /** The conversation it stands in, whose Crew tab an answer opens. */
  readonly threadRef: ScopedThreadRef | null;
  /** The crewmate whose conversation this is; `null` in the Mate's own. */
  readonly crewmate: string | null;
  /** The composer's top holds the ask this conversation's turn stopped on. */
  readonly composerAsks: boolean;
}): {
  readonly line: CrewPulseLine | null;
  /** The Mate has several crews: the line names its crew. */
  readonly named: boolean;
  readonly press: CrewLinePress | null;
  /** The run card's dialog its press may open, mounted beside the line. */
  readonly dialog: ReactNode;
} {
  const frames = useCrewFramesOfMate(environmentId);
  const run = useCrewRunNow({ environmentId });
  const whoLivesHere = useZeropsMate(environmentId);
  const mateName = whoLivesHere.kind === "mate" ? whoLivesHere.mate.name : MATE_WORD;
  const project = useEnvironmentProjectRef(environmentId);
  const people = useHqProjectPerson(project?.projectId ?? "");
  const viewer = useZeropsSessionOptional()?.user?.id;
  const ownerOf = zeropsMateOwnerOf(people?.owner, viewer);
  const owner = ownerOf === undefined || ownerOf.isViewer ? null : ownerOf.name;
  const reach = useMateReach(environmentId);
  const showCard = useShowCrewTask(environmentId);
  // The crew whose run the card reads: the Mate's crew at work, else its first that stands.
  const atWork = useCrewAtWorkId(environmentId);
  const asking = frames.find(({ crewId }) => crewId === atWork)?.crew.snapshot ?? null;
  const card = run.card;
  const waits = card?.waits ?? null;
  const saidInComposer = waits !== null && waits.asks && composerAsks && waits.face === crewmate;
  const asks = waits === null || saidInComposer || !run.acts ? null : waits;
  const line = useMemo(
    () =>
      mateCrewPulse(
        frames.flatMap(({ crew }) => {
          const snapshot = crew.snapshot;
          if (snapshot === null) return [];
          const drawn = snapshotCrewPulse({
            snapshot,
            asks:
              asks !== null && snapshot.crewId === asking?.crewId
                ? { handle: asks.face, words: asks.words }
                : null,
            mateName,
            owner,
          });
          return drawn === null ? [] : [drawn];
        }),
      ),
    [asking?.crewId, asks, frames, mateName, owner],
  );
  const press = ((): CrewLinePress | null => {
    if (line?.state !== "asks" || asks === null || card === null) return null;
    const own = card.press;
    if (own !== null)
      return {
        label: own.label,
        variant: own.variant,
        disabled: own.disabled || run.pressing !== null,
        onPress: (from) => run.onAct(own, from),
      };
    // An answer written on the crew (a question, words for a lead that planned nothing).
    const row = asking?.attention.find((need) => need.id === asks.needId);
    if (card.reply === null || row === undefined || asking === null) return null;
    // Its field stands on the run's card (`crewTaskCardOf`); a run no conversation shows has the
    // Crew tab's.
    const place = asking.run === null ? null : crewTaskCardOf(asking.run);
    if (place === null && (threadRef === null || !panelDraws({ kind: "crew" }, reach))) return null;
    const name =
      asking.crewmates.find((mate) => mate.handle === row.handle)?.displayName ?? mateName;
    const crewId = asking.crewId;
    return {
      label: crewNeedAct(name, { kind: "row", row: row.kind }).word,
      variant: "primary",
      disabled: false,
      onPress: () => {
        if (place !== null) showCard(place);
        else if (threadRef !== null) openCrewView(threadRef, { kind: "crew", crew: crewId });
      },
    };
  })();
  return { line, named: frames.length > 1, press, dialog: run.dialog };
}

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

/**
 * A crew's run as its card in the Crew visit counts it: the one meter the menu and its card in
 * the chat draw (`useCrewRunNow`); `null` before a plan.
 */
export function useCrewRunMeter(environmentId: EnvironmentId, crewId: string) {
  return useCrewRunNow({ environmentId, crewId }).card?.meter ?? null;
}
