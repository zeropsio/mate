/**
 * What a Mate's crews show of their pulses in its conversation, read from their own feeds: the rows
 * of the crews card, and what of the crew at work waits on the reader. Surfaces draw these answers
 * and decide nothing.
 */
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import type { BuilderTurn } from "@t3tools/client-runtime/zerops/crew/builderWork";
import {
  crewAtWorkNow,
  crewFacesAtWork,
  crewPulsePieces,
  snapshotCrewPulse,
} from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { crewmateAsks } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import { crewNeedAct } from "@t3tools/client-runtime/zerops/crew/phrases";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ScopedThreadRef, ServerProvider } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";

import { useCrewRunNow } from "~/components/ask/CrewRunCard";
import type { CrewCardRun, CrewCardWait } from "~/components/chat/appBar/CrewsCard";
import { crewTaskCardOf } from "~/components/chat/conversationCards.logic";
import { panelDraws } from "~/components/zerops/panelDoors.logic";
import { crewRunsOnMarks } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import { useHourClock } from "~/hooks/useHourClock";
import { buildThreadRouteParams } from "~/threadRoutes";
import { openCrewView } from "~/zerops/crew/crewTab";
import { type CrewOfMate, useCrew, useCrewsOfMate } from "~/zerops/crew/useCrew";
import { environmentActivitiesAtom } from "~/zerops/mateActivityAtoms";
import { useMateProviders } from "~/zerops/crew/useMateProviders";
import { useMateReach } from "~/zerops/useMateReadOnly";
import { useZeropsMateOwners } from "~/zerops/useZeropsMateOwners";

import { crewNeedActions } from "./CrewRows.logic";
import { useCrewOpenLogins } from "./useCrewLimit";
import { useShowCrewTask } from "./useShowCrewTask";

/**
 * What of the Mate's crew at work waits on the reader, as its run's card says it (`run`,
 * `useCrewRunNow`): the card's words for it and the card's own press (Resume, Keep going, Accept).
 * An answer written on the crew goes to its field: on the run's card (`useShowCrewTask`), else in
 * the Crew tab. It says whom it is about: the one who asks, everyone a limit holds, or nobody where
 * it is the run itself; a paused run asks nothing, it stands until its press (`paused`). `null`
 * while nothing waits, and in a colleague's Mate.
 */
function useCrewRunWait({
  environmentId,
  threadRef,
  mateName,
  run,
}: {
  readonly environmentId: EnvironmentId;
  /** The conversation whose Crew tab an answer opens; `null` off a conversation. */
  readonly threadRef: ScopedThreadRef | null;
  readonly mateName: string;
  /** The crew at work's run, whose presses move it on. */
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
 * Everything of the Mate's crews that waits on the reader, each with its one press: what the run of
 * the crew at work waits on first (`useCrewRunWait`), then everyone else who asks, in any crew, in
 * their own words (`crewmateAsks`). In the crew `run` presses for, the press is the need's own (Try
 * again, Review), sent as the run's card sends it; any other opens where the need is answered. None
 * in a colleague's Mate (`watching`).
 */
export function useCrewWaits({
  watching,
  ...of
}: Parameters<typeof useCrewRunWait>[0] & {
  /** The reader only reads along: what waits on a person waits for whose Mate it is. */
  readonly watching: boolean;
}): ReadonlyArray<CrewCardWait> {
  const { environmentId, threadRef, mateName, run } = of;
  const first = useCrewRunWait(of);
  const crews = useCrewsOfMate(environmentId);
  const { snapshot: pressed } = useCrew(environmentId);
  const reach = useMateReach(environmentId);
  const openLogins = useCrewOpenLogins(environmentId);
  const clock = useHourClock();
  const navigate = useNavigate();
  if (watching) return [];
  const rest = crews.flatMap(({ crewId, crew: { snapshot } }): ReadonlyArray<CrewCardWait> => {
    if (snapshot === null) return [];
    const said = first?.crewId === crewId ? first.who : [];
    return crewmateAsks(snapshot, mateName, clock)
      .filter(({ who }) => !who.some((handle) => said.includes(handle)))
      .map(({ need, who, words, act, opens }) => {
        const [own] =
          run.acts && pressed?.crewId === crewId
            ? crewNeedActions(need, snapshot, mateName, openLogins)
            : [];
        const sent = own?.kind === "command" || own?.kind === "review" ? own : null;
        const tab = threadRef !== null && panelDraws({ kind: "crew" }, reach) ? threadRef : null;
        const open =
          opens.kind === "conversation"
            ? () =>
                void navigate({
                  to: "/$environmentId/$threadId",
                  params: buildThreadRouteParams(scopeThreadRef(environmentId, opens.thread)),
                })
            : tab === null
              ? null
              : () =>
                  openCrewView(tab, { kind: "crewmate", handle: opens.handle, crew: opens.crewId });
        return {
          crewId,
          words,
          who,
          about: snapshot.board.tasks.find((task) => task.id === need.taskId)?.title ?? null,
          paused: false,
          press:
            sent !== null
              ? {
                  label: sent.label,
                  disabled: run.pressing !== null,
                  onPress: (from) => run.onAct(sent, from),
                }
              : open === null
                ? null
                : { label: act, disabled: false, onPress: open },
        };
      });
  });
  return first === null ? rest : [first, ...rest];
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
 * since when, its lead between pieces among them (`now`); in its line's words, what the crew does
 * by itself or stands for while no crewmate works; and what each crewmate runs on, as the Mate's
 * logins name it, which is all a crew with no task has.
 * `owner` is whose Mate it is, where that is not the reader.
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
      const read = crewPulsePieces({ snapshot, view: crew.view, current: crew.current, mateName });
      const line = snapshotCrewPulse({ snapshot, asks: null, mateName, owner });
      const atWork = crewFacesAtWork(crew);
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
        pieces: read ?? [],
        now,
        // The last frame's working crewmates, reached or not: its line would only name them again.
        still:
          line === null || line.upNext || crewAtWorkNow({ ...crew, current: true }).size > 0
            ? null
            : { words: line.words, moves: crew.current && line.state === "works" },
        runsOn: crewRunsOnMarks(snapshot.crewmates, logins),
      };
      return [[crewId, run] as const];
    }),
  );
}

/**
 * Whether a crewmate is at its own piece: its turn runs, none does, or its Mate is not reached to
 * say so.
 */
export function useBuilderTurn(
  environmentId: EnvironmentId | null,
  crewId: string,
  handle: string | null,
): BuilderTurn {
  const read = useCrew(environmentId, crewId);
  if (!read.current) return "unseen";
  return handle !== null && crewAtWorkNow(read).has(handle) ? "runs" : "none";
}

/**
 * A crew's run as its card in the Crew visit counts it: the one meter the menu and its card in
 * the chat draw (`useCrewRunNow`); `null` before a plan.
 */
export function useCrewRunMeter(environmentId: EnvironmentId, crewId: string) {
  return useCrewRunNow({ environmentId, crewId }).card?.meter ?? null;
}
