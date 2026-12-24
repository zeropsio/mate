/**
 * *Give it a task* as every place that offers it draws and sends it (`TaskSlot`): the Crew tab's card
 * and the crews' card under the top bar. The Board's tasks the crew may be given and the press that
 * gives one (`useCrewGive`), held on its slot from the press until HQ or the crew answers; why a start
 * would be refused now, with the ask to the Mate that clears it; and the Board's New task, written for
 * this crew, whose put takes the task for it. What a Give came back with goes to `onFailure`, in
 * words; `null` as one starts.
 */
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import { crewStartOptions } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import {
  crewLandingAsk,
  crewLandingAskPress,
  crewLandingRefusal,
  crewNamingTheMate,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewSnapshot, EnvironmentId } from "@t3tools/contracts";
import type { HqPutTaskRequest } from "@t3tools/shared/hqIntake";
import { useEffect, useEffectEvent, useState } from "react";

import { useMateAppId } from "../useTaskSession";
import { crewGiveRefusalWords } from "./crewGiveRefusal";
import type { UseCrewCommand } from "./useCrewCommand";
import { useCrewGive } from "./useCrewGive";

/** What a crew may be given, and the presses that give it. */
export interface CrewGiving {
  /** The Board's tasks it may be given, in the Board's order. */
  readonly tasks: ReadonlyArray<{ readonly id: string; readonly title: string }>;
  /** A task on its way to the crew, by its title where the Board has one; `null` while none is. */
  readonly giving: { readonly title: string | null } | null;
  readonly onGive: (taskId: string) => void;
  /**
   * The Board's New task, written for this crew and given it once put; `null` where none may be
   * put (`CrewGive.newTaskMate`).
   */
  readonly onNewTask: (() => void) | null;
  /**
   * Why a start would be refused now, in the Mate's words (`snapshot.landing`), with the ask to
   * the Mate that clears it; `null` while a task may be given.
   */
  readonly held: {
    readonly words: string;
    readonly ask: string;
    readonly onAsk: () => void;
  } | null;
}

/** The Board's New task dialog as it is written for the crew (`NewBoardTaskDialog` draws it). */
export interface CrewNewTask {
  readonly appId: string;
  readonly for: {
    readonly mateProjectId: string;
    readonly crewName: string;
    readonly take: (() => NonNullable<HqPutTaskRequest["take"]>) | undefined;
  };
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onPut: (taskId: string | null) => void;
}

export function useCrewGiving({
  environmentId,
  crewId,
  crewName,
  commands,
  meter,
  hasLead,
  mateName,
  landing,
  onAskMate,
  onFailure,
}: {
  readonly environmentId: EnvironmentId;
  readonly crewId: string;
  readonly crewName: string;
  readonly commands: UseCrewCommand;
  /** How its crewmates' logins are billed (`crewMetered`): where the run it starts stops. */
  readonly meter: CrewMeter;
  readonly hasLead: boolean;
  readonly mateName: string;
  readonly landing: CrewSnapshot["landing"];
  /** Sends the Mate a request and answers with any refusal. */
  readonly onAskMate: (draft: string) => Promise<string | null>;
  readonly onFailure: (words: string | null) => void;
}): { readonly giving: CrewGiving; readonly newTask: CrewNewTask | null } {
  const give = useCrewGive(environmentId, crewId, commands);
  const appId = useMateAppId(environmentId);
  // On its way, through the crew's files, its start and HQ's take: the slot holds the task already.
  const [giving, setGiving] = useState<CrewGiving["giving"]>(null);
  const start = () => ({ _tag: "start" as const, ...crewStartOptions(meter, hasLead) });
  const giveTask = async (taskId: string) => {
    onFailure(null);
    setGiving({ title: give.tasks.find((task) => task.id === taskId)?.title ?? null });
    const given = await give.give(taskId, start());
    setGiving(null);
    if (!given.given) onFailure(crewGiveRefusalWords(given.why, mateName));
  };
  // For a Mate that does not start a Take's crew itself, a New task is given once this host draws the
  // Board read that holds it, so the Give reads it among the crew's tasks.
  const { takeOnPut } = give;
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [putToGive, setPutToGive] = useState<string | null>(null);
  const givePut = useEffectEvent((taskId: string) => void giveTask(taskId));
  useEffect(() => {
    if (putToGive === null) return;
    setPutToGive(null);
    givePut(putToGive);
  }, [putToGive]);
  const refusal = landing?.refusal;
  return {
    giving: {
      tasks: give.tasks,
      giving,
      onGive: (taskId) => void giveTask(taskId),
      onNewTask: appId === null || give.newTaskMate === null ? null : () => setNewTaskOpen(true),
      // Where a start would land in an open Draft, the Mate's own refusal, before the press.
      held:
        refusal == null
          ? null
          : {
              words: crewNamingTheMate(crewLandingRefusal(refusal), mateName),
              ask: crewLandingAskPress(mateName),
              onAsk: () => void onAskMate(crewLandingAsk(refusal)).then(onFailure),
            },
    },
    newTask:
      appId === null || give.newTaskMate === null
        ? null
        : {
            appId,
            for: {
              mateProjectId: give.newTaskMate,
              crewName,
              take: takeOnPut === null ? undefined : () => takeOnPut(start()),
            },
            open: newTaskOpen,
            onOpenChange: setNewTaskOpen,
            onPut: (taskId) => {
              if (taskId !== null && takeOnPut === null) setPutToGive(taskId);
            },
          },
  };
}
