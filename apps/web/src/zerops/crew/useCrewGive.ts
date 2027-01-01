/**
 * HQ takes the task for the crew in one write. Its Mate starts the crew from that Take,
 * even if the person closes the tab before HQ answers.
 */
import type { BoardOffers } from "@t3tools/client-runtime/data";
import type { CrewCommand, EnvironmentId } from "@t3tools/contracts";
import type { HqPutTaskRequest, HqTakeTaskRequest } from "@t3tools/shared/hqIntake";
import { useMemo } from "react";

import { useMateOfEnvironment } from "../accountEnvironments";
import { useBoardOffers } from "../useBoardTasks";
import { taskNotStarted } from "@t3tools/client-runtime/zerops/work/taskWork";
import {
  useAppTaskSource,
  useBoardTaskWrites,
  type BoardTaskWrites,
} from "../useTaskSourceSettings";
import { useMateAppId } from "../useTaskSession";

/** Why a Give gave nothing: the source's own answer where one came, else what stood in the way. */
export type CrewGiveRefusal =
  /** HQ did not take the task, in its words. */
  | { readonly kind: "board"; readonly words: string }
  /** HQ never answered a Take onto the crew: it may have taken it, and its Mate starts the crew then. */
  | { readonly kind: "take-unanswered" }
  /** The task is no longer one the Board offers this Mate. */
  | { readonly kind: "task-gone" }
  /** The Board cannot be written yet: its application or the Mate's project is not known. */
  | { readonly kind: "board-unwritable" };

/** How a Give went: given, or not and why. */
export type CrewGiven =
  | { readonly given: true }
  | { readonly given: false; readonly why: CrewGiveRefusal };

export interface CrewGive {
  /** The Board's tasks this Mate may take, in the Board's order. */
  readonly tasks: ReadonlyArray<{ readonly id: string; readonly title: string }>;
  /**
   * The Mate a New task written for the crew is put for, by project id; `null` where none can be:
   * the Board cannot be written, or the Mate is not known.
   */
  readonly newTaskMate: string | null;
  /** HQ says the reader may put on the Board; `undefined` while that is not read. */
  readonly mayPut: boolean | undefined;
  /** A new task's Take in the same put, once the Mate's project is known. */
  readonly takeOnPut: ((start: CrewStartPress) => NonNullable<HqPutTaskRequest["take"]>) | null;
  /** Hands the task to the crew with `start`'s values. */
  readonly give: (taskId: string, start: CrewStartPress) => Promise<CrewGiven>;
}

type GivableTask = Parameters<typeof taskNotStarted>[0] & {
  readonly id: string;
  readonly title: string;
};

/** The Board's tasks a crew of the Mate in `mateProjectId` may be given, in the Board's order. */
export function crewGivableTasks<Task extends GivableTask>(
  held: ReadonlyArray<Task> | null,
  offers: BoardOffers | undefined,
  mateProjectId: string | undefined,
): ReadonlyArray<Task> {
  return held === null || mateProjectId === undefined
    ? []
    : held.filter(
        (task) =>
          // HQ's offer alone is not enough: a task whose work already went out is no task to give.
          taskNotStarted(task) &&
          (offers?.tasks?.[task.id]?.takeInto ?? []).includes(mateProjectId),
      );
}

interface CrewGiveTo {
  readonly crewId: string;
  /** The tasks it may be given, each with the mark of the words the person read (`wordsMark`). */
  readonly tasks: ReadonlyArray<{ readonly id: string; readonly wordsMark?: string | undefined }>;
  readonly writes: Pick<BoardTaskWrites, "take"> | null;
  readonly mateProjectId: string | undefined;
}

type CrewStartPress = Extract<CrewCommand, { readonly _tag: "start" }>;

/** The crew a Take names, started with `start`'s values by its Mate. */
const crewTakeOf = (
  crewId: string,
  start: CrewStartPress,
): NonNullable<HqTakeTaskRequest["crew"]> => ({
  crewId,
  start: {
    stopAtUsagePercent: start.stopAtUsagePercent,
    landing: start.landing,
    devGrant: start.devGrant,
    ...(start.draft === undefined ? {} : { draft: start.draft }),
  },
});

/** Hands `taskId` to the crew with `start`'s values: every surface that gives a crew a task. */
export async function giveCrewTask(
  to: CrewGiveTo,
  taskId: string,
  start: CrewStartPress,
): Promise<CrewGiven> {
  const { crewId, writes, mateProjectId } = to;
  const refused = (why: CrewGiveRefusal): CrewGiven => ({ given: false, why });
  const task = to.tasks.find((row) => row.id === taskId);
  if (task === undefined) return refused({ kind: "task-gone" });
  if (writes === null || mateProjectId === undefined) return refused({ kind: "board-unwritable" });
  const crew = crewTakeOf(crewId, start);
  const taken = await writes.take(taskId, mateProjectId, task.wordsMark, crew);
  if (taken.kind === "done") return { given: true };
  return refused(
    taken.kind === "refused" ? { kind: "board", words: taken.words } : { kind: "take-unanswered" },
  );
}

export function useCrewGive(environmentId: EnvironmentId, crewId: string): CrewGive {
  const appId = useMateAppId(environmentId);
  const offers = useBoardOffers(appId);
  const { setting } = useAppTaskSource("hqAppTasks", appId).read;
  const writes = useBoardTaskWrites(appId);
  const mateProjectId = useMateOfEnvironment(environmentId)?.projectId;
  const held = setting.state === "known" ? setting.held : null;
  const tasks = useMemo(
    () => crewGivableTasks(held, offers, mateProjectId),
    [held, mateProjectId, offers],
  );
  return {
    tasks: tasks.map((task) => ({ id: task.id, title: task.title })),
    newTaskMate: writes === null || mateProjectId === undefined ? null : mateProjectId,
    mayPut: offers?.put,
    takeOnPut:
      mateProjectId !== undefined
        ? (start) => ({ mateProjectId, crew: crewTakeOf(crewId, start) })
        : null,
    give: (taskId, start) => giveCrewTask({ crewId, tasks, writes, mateProjectId }, taskId, start),
  };
}
