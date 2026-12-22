/**
 * *Give it a task*: the Board tasks the crew's Mate may take (the Board's `takeInto`, the one rule
 * its rows read too), and the press that hands one to the crew. Giving writes the task as the
 * crew's brief, starts a run for it from the Mate's main conversation (`from.task`, so the run
 * reports on that task), its title as the goal the lead is told to plan, and only then takes the
 * task into the Mate: the Mate hears a taken task a crew already holds as the crew's, never as a
 * turn of its main conversation too. A Mate that starts a Take's crew itself (`capabilities.crewTake`,
 * Board protocol 6) is given the task in HQ's one Take that names the crew: the Mate writes the
 * brief and starts the run as it hears the take, so a tab that closes after the press leaves
 * nothing half, and a refused Take has nothing to undo. Older Mates get the steps below. While another of the Mate's crews works, the start waits as
 * this crew's Up next, and holds the task as well. Where HQ refuses the take, or never answers it,
 * the crew lets the task go again: its Up next dropped, or the run it started stopped. Where the crew refuses the start,
 * the brief it had is written back, so it never names a task it was not given: the start cannot go
 * first, since the run's lead reads the brief as it starts. A builder's copy that holds work no
 * Draft has refuses nothing: the start, accepted, waits on the Mate to land or discard that work,
 * and keeps the task meanwhile (`CrewRunStarting.held`). A task written for the crew is the
 * Board's New task put for its Mate alone (`newTaskMate`), then given as any other.
 */
import { crewHoldOf } from "@t3tools/client-runtime/zerops/crew/crews";
import type { BoardOffers } from "@t3tools/client-runtime/data";
import type { AtomCommandResult } from "@t3tools/client-runtime/state/runtime";
import type {
  CrewCommand,
  CrewFiles,
  CrewSnapshot,
  EnvironmentId,
  ThreadId,
} from "@t3tools/contracts";
import type { HqPutTaskRequest, HqTakeTaskRequest } from "@t3tools/shared/hqIntake";
import {
  CREW_BRIEF_FILE,
  CREW_HOME_FILE,
  parseCrewHome,
  renderCrewHome,
} from "@t3tools/shared/crewHome";
import { useMemo } from "react";

import { useMateOfEnvironment } from "../accountEnvironments";
import { useBoardOffers, useMateMainConversation } from "../useBoardTasks";
import { taskNotStarted } from "@t3tools/client-runtime/zerops/work/taskWork";
import {
  useAppTaskSource,
  useBoardTaskWrites,
  type BoardTaskWrites,
} from "../useTaskSourceSettings";
import { useAtomCommand } from "../../state/use-atom-command";
import { useMateAppId } from "../useTaskSession";
import { useMateTakesCrews } from "./useMateMakesCrews";
import { crewCommands } from "./crewCommands";
import { withBrief } from "./crewHome";
import type { CrewFailureCause, CrewRequests, UseCrewCommand } from "./useCrewCommand";

/** Why a Give gave nothing: the source's own answer where one came, else what stood in the way. */
export type CrewGiveRefusal =
  /** HQ did not take the task, in its words. */
  | { readonly kind: "board"; readonly words: string }
  /** HQ never answered the take: the crew let the task go. */
  | { readonly kind: "unanswered" }
  /** HQ never answered a Take onto the crew: it may have taken it, and its Mate starts the crew then. */
  | { readonly kind: "take-unanswered" }
  /** The crew refused a request (`commands.lastFailure()`); `null`: the Mate never answered. */
  | { readonly kind: "crew"; readonly failure: CrewFailureCause | null }
  /** The task is no longer one the Board offers this Mate. */
  | { readonly kind: "task-gone" }
  /** The Board cannot be written yet: its application or the Mate's project is not known. */
  | { readonly kind: "board-unwritable" }
  /** The Mate's main conversation, where the crew's run stands, has not arrived yet. */
  | { readonly kind: "no-main" }
  /** The crew's files were read and do not parse as its home. */
  | { readonly kind: "home-unreadable" };

/** How a Give went: given, or not and why. */
export type CrewGiven =
  | { readonly given: true }
  | { readonly given: false; readonly why: CrewGiveRefusal };

export interface CrewGive {
  /** The Board's tasks this Mate may take, in the Board's order. */
  readonly tasks: ReadonlyArray<{ readonly id: string; readonly title: string }>;
  /**
   * The Mate a New task written for the crew is put for, by project id; `null` where none may be
   * put: the Board cannot be written, the reader may not put on it, or the Mate is not known.
   */
  readonly newTaskMate: string | null;
  /**
   * A New task's take for the crew with `start`'s values, in its put's own write; `null` for a Mate
   * that does not start a Take's crew itself, which is given the task once put (`give`).
   */
  readonly takeOnPut: ((start: CrewStartPress) => NonNullable<HqPutTaskRequest["take"]>) | null;
  /** Hands the task to the crew with `start`'s values. */
  readonly give: (
    taskId: string,
    start: Extract<CrewCommand, { readonly _tag: "start" }>,
  ) => Promise<CrewGiven>;
}

/** The crew home's files a Give writes: the brief, and the home that names its title. */
const BRIEF_FILES: ReadonlySet<string> = new Set([CREW_HOME_FILE, CREW_BRIEF_FILE]);

/** A Board task as a Give reads it: whether it started, and the words its brief is written from. */
type GivableTask = Parameters<typeof taskNotStarted>[0] & {
  readonly id: string;
  readonly title: string;
  readonly brief?: string | null | undefined;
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

/** What a Give reads and writes through: the crew's requests, the Board and the Mate's main conversation. */
export interface CrewGiveTo {
  readonly environmentId: EnvironmentId;
  readonly crewId: string;
  readonly requests: CrewRequests;
  /** `crewGivableTasks`. */
  readonly tasks: ReadonlyArray<GivableTask>;
  readonly writes: BoardTaskWrites | null;
  readonly mateProjectId: string | undefined;
  /** The Mate starts a Take's crew itself (`capabilities.crewTake`). */
  readonly mateTakesCrew: boolean;
  readonly main: ThreadId | undefined;
  /** Reads the crew's snapshot at the press (`crewCommands.snapshot`). */
  readonly readRun: (target: {
    readonly environmentId: EnvironmentId;
    readonly crewId: string;
  }) => Promise<AtomCommandResult<CrewSnapshot, unknown>>;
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
  start: Extract<CrewCommand, { readonly _tag: "start" }>,
): Promise<CrewGiven> {
  const { environmentId, crewId, requests: commands, writes, mateProjectId, main } = to;
  /**
   * HQ refused the take: the crew lets go of the task its Mate was never given. A start that went
   * at once, begun or still getting its code, is stopped, as the crew's snapshot reads its run; one
   * that waits, or whose run the snapshot does not show yet, has its Up next dropped, which the
   * engine refuses for any other.
   */
  const letGo = async () => {
    const read = await to.readRun({ environmentId, crewId });
    const held = read._tag === "Success" ? crewHoldOf(read.value, taskId) : null;
    await commands.send(
      held?.kind === "run"
        ? { _tag: "stop", runId: held.runId }
        : { _tag: "dropUpNext", task: taskId },
    );
  };
  const refused = (why: CrewGiveRefusal): CrewGiven => ({ given: false, why });
  const crewRefused = (): CrewGiven => refused({ kind: "crew", failure: commands.lastFailure() });
  /** The brief and the home that names it, as the crew had them, written and applied again. */
  const restore = async (had: CrewFiles["files"]) => {
    const files = had.filter((file) => BRIEF_FILES.has(file.path));
    if (await commands.writeFiles({ files })) {
      await commands.send({ _tag: "briefSave", apply: "nextTurn" });
    }
  };
  const task = to.tasks.find((row) => row.id === taskId);
  if (task === undefined) return refused({ kind: "task-gone" });
  if (writes === null || mateProjectId === undefined) return refused({ kind: "board-unwritable" });
  if (to.mateTakesCrew) {
    const taken = await writes.take(taskId, mateProjectId, crewTakeOf(crewId, start));
    if (taken.kind === "done") return { given: true };
    return refused(
      taken.kind === "refused"
        ? { kind: "board", words: taken.words }
        : { kind: "take-unanswered" },
    );
  }
  // The crew's card stands in the main conversation; without one there is nowhere to hold it.
  if (main === undefined) return refused({ kind: "no-main" });
  const files = await commands.readFiles();
  if (files === null) return crewRefused();
  const definition = parseCrewHome("crew", files.files).definition;
  if (definition === undefined) return refused({ kind: "home-unreadable" });
  const brief = `${task.title}\n\n${task.brief ?? ""}`.trim();
  const written = renderCrewHome(withBrief(definition, task.title, `${brief}\n`)).filter((file) =>
    BRIEF_FILES.has(file.path),
  );
  if (!(await commands.writeFiles({ files: written }))) return crewRefused();
  const from = { conversationId: main, task: taskId };
  const started =
    (await commands.send({ _tag: "briefSave", apply: "nextTurn" })) !== null &&
    (await commands.send({ ...start, from, goal: task.title })) !== null;
  if (!started) {
    // Read before the restore's own requests replace it.
    const failed = crewRefused();
    await restore(files.files);
    return failed;
  }
  const taken = await writes.take(taskId, mateProjectId);
  if (taken.kind === "done") return { given: true };
  // A crew is never left queued or started on a take HQ did not answer: it lets go as on a
  // refusal. A run that already told HQ its start meets HQ's answer there too: the Mate lets go of
  // a task HQ says it does not hold.
  await letGo();
  return refused(
    taken.kind === "refused" ? { kind: "board", words: taken.words } : { kind: "unanswered" },
  );
}

/** `crewId`: the crew `commands` reach, whose snapshot says what its start became. */
export function useCrewGive(
  environmentId: EnvironmentId,
  crewId: string,
  commands: UseCrewCommand,
): CrewGive {
  const appId = useMateAppId(environmentId);
  const offers = useBoardOffers(appId);
  const { setting } = useAppTaskSource("hqAppTasks", appId).read;
  const writes = useBoardTaskWrites(appId);
  const mateProjectId = useMateOfEnvironment(environmentId)?.projectId;
  const main = useMateMainConversation(environmentId);
  const mateTakesCrew = useMateTakesCrews(environmentId);
  const readRun = useAtomCommand(crewCommands.snapshot, "zerops crew snapshot");
  const held = setting.state === "known" ? setting.held : null;
  const tasks = useMemo(
    () => crewGivableTasks(held, offers, mateProjectId),
    [held, mateProjectId, offers],
  );
  return {
    tasks: tasks.map((task) => ({ id: task.id, title: task.title })),
    newTaskMate:
      writes === null || offers?.put !== true || mateProjectId === undefined ? null : mateProjectId,
    takeOnPut:
      mateTakesCrew && mateProjectId !== undefined
        ? (start) => ({ mateProjectId, crew: crewTakeOf(crewId, start) })
        : null,
    give: (taskId, start) =>
      giveCrewTask(
        {
          environmentId,
          crewId,
          requests: commands,
          tasks,
          writes,
          mateProjectId,
          mateTakesCrew,
          main,
          readRun,
        },
        taskId,
        start,
      ),
  };
}
