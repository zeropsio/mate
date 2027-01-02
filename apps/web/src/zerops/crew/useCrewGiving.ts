/**
 * The Crew tab and the top bar use the same Give action. HQ takes the task for the crew.
 * If a start would fail, both surfaces offer to ask the Mate to clear the refusal.
 */
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import { crewStartOptions } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import {
  crewLandingAsk,
  crewLandingAskPress,
  crewGiveHeld,
  crewNamingTheMate,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewSnapshot, EnvironmentId } from "@t3tools/contracts";
import type { HqPutTaskRequest } from "@t3tools/shared/hqIntake";
import { useState } from "react";

import { useMateAppId } from "../useTaskSession";
import { crewGiveRefusalWords } from "./crewGiveRefusal";
import { useCrewGive } from "./useCrewGive";

/** What a crew may be given, and the presses that give it. */
export interface CrewGiving {
  /** The Board's tasks it may be given, in the Board's order. */
  readonly tasks: ReadonlyArray<{ readonly id: string; readonly title: string }>;
  /** A task on its way to the crew, by its title where the Board has one; `null` while none is. */
  readonly giving: { readonly title: string | null } | null;
  readonly onGive: (taskId: string) => void;
  /** A new task includes the crew in its put. */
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
    readonly crewId: string;
    readonly crewName: string;
    readonly take: () => NonNullable<HqPutTaskRequest["take"]>;
  };
  /** Its press puts (`CrewGive.mayPut`); while not, what is written in it stays. */
  readonly mayPut: boolean | undefined;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

export function useCrewGiving({
  environmentId,
  crewId,
  crewName,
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
  /** How its crewmates' logins are billed (`crewMetered`): where the run it starts stops. */
  readonly meter: CrewMeter;
  readonly hasLead: boolean;
  readonly mateName: string;
  readonly landing: CrewSnapshot["landing"];
  /** Sends the Mate a request and answers with any refusal. */
  readonly onAskMate: (draft: string) => Promise<string | null>;
  readonly onFailure: (words: string | null) => void;
}): { readonly giving: CrewGiving; readonly newTask: CrewNewTask | null } {
  const give = useCrewGive(environmentId, crewId);
  const appId = useMateAppId(environmentId);
  const [giving, setGiving] = useState<CrewGiving["giving"]>(null);
  const start = () => ({ _tag: "start" as const, ...crewStartOptions(meter, hasLead) });
  const giveTask = async (taskId: string) => {
    onFailure(null);
    setGiving({ title: give.tasks.find((task) => task.id === taskId)?.title ?? null });
    const given = await give.give(taskId, start());
    setGiving(null);
    if (!given.given) onFailure(crewGiveRefusalWords(given.why));
  };
  const { newTaskMate, mayPut, takeOnPut } = give;
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const newTask: CrewNewTask | null =
    appId === null || newTaskMate === null || takeOnPut === null
      ? null
      : {
          appId,
          for: {
            mateProjectId: newTaskMate,
            crewId,
            crewName,
            take: () => takeOnPut(start()),
          },
          mayPut,
          open: newTaskOpen,
          onOpenChange: setNewTaskOpen,
        };
  const refusal = landing?.refusal;
  return {
    giving: {
      tasks: give.tasks,
      giving,
      onGive: (taskId) => void giveTask(taskId),
      onNewTask: newTask === null || mayPut !== true ? null : () => setNewTaskOpen(true),
      // Where a start would land in an open Draft, the Mate's own refusal, before the press.
      held:
        refusal == null
          ? null
          : {
              words: crewNamingTheMate(crewGiveHeld(refusal), mateName),
              ask: crewLandingAskPress(mateName),
              onAsk: () => void onAskMate(crewLandingAsk(refusal)).then(onFailure),
            },
    },
    newTask,
  };
}
