/**
 * *Give it a task*: the Board tasks the crew's Mate may take (the Board's `takeInto`, the one rule
 * its rows read too), and the press that hands one to the crew. Giving writes the task as the
 * crew's brief, starts a run for it from the Mate's main conversation (`from.task`, so the run
 * reports on that task), its title as the goal the lead is told to plan, and only then takes the
 * task into the Mate: the Mate hears a taken task a crew already holds as the crew's, never as a
 * turn of its main conversation too. While another of the Mate's crews works, the start waits as
 * this crew's Up next, and holds the task as well. Where HQ refuses the take, the crew lets the task
 * go again: its Up next dropped, or the run it started stopped. Where the crew refuses the start,
 * the brief it had is written back, so it never names a task it was not given: the start cannot go
 * first, since the run's lead reads the brief as it starts.
 */
import { crewHoldOf } from "@t3tools/client-runtime/zerops/crew/crews";
import type { CrewCommand, CrewFiles, EnvironmentId } from "@t3tools/contracts";
import {
  CREW_BRIEF_FILE,
  CREW_HOME_FILE,
  parseCrewHome,
  renderCrewHome,
} from "@t3tools/shared/crewHome";
import { useMemo } from "react";

import { useMateOfEnvironment } from "../accountEnvironments";
import { useBoardOffers, useMateMainConversation } from "../useBoardTasks";
import { taskNotStarted } from "../taskStatus";
import { useAppTaskSource, useBoardTaskWrites } from "../useTaskSourceSettings";
import { useAtomCommand } from "../../state/use-atom-command";
import { useMateAppId } from "../useTaskSession";
import { crewCommands } from "./crewCommands";
import { withBrief } from "./crewHome";
import type { CrewFailureCause, UseCrewCommand } from "./useCrewCommand";

/** Why a Give gave nothing: the source's own answer where one came, else what stood in the way. */
export type CrewGiveRefusal =
  /** HQ did not take the task, in its words. */
  | { readonly kind: "board"; readonly words: string }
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
  /** Hands the task to the crew with `start`'s values. */
  readonly give: (
    taskId: string,
    start: Extract<CrewCommand, { readonly _tag: "start" }>,
  ) => Promise<CrewGiven>;
}

/** The crew home's files a Give writes: the brief, and the home that names its title. */
const BRIEF_FILES: ReadonlySet<string> = new Set([CREW_HOME_FILE, CREW_BRIEF_FILE]);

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
  const runRead = useAtomCommand(crewCommands.snapshot, "zerops crew snapshot");
  const held = setting.state === "known" ? setting.held : null;
  const tasks = useMemo(
    () =>
      held === null || mateProjectId === undefined
        ? []
        : held.filter(
            (task) =>
              // HQ's offer alone is not enough: a task whose work already went out is no task to give.
              taskNotStarted(task) &&
              (offers?.tasks?.[task.id]?.takeInto ?? []).includes(mateProjectId),
          ),
    [held, mateProjectId, offers],
  );
  /**
   * HQ refused the take: the crew lets go of the task its Mate was never given. A start that went
   * at once is stopped, as the crew's snapshot reads its run; one that waits, or whose run the
   * snapshot does not show yet, has its Up next dropped, which the engine refuses for any other.
   */
  const letGo = async (taskId: string) => {
    const read = await runRead({ environmentId, crewId });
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
  const give: CrewGive["give"] = async (taskId, start) => {
    const task = tasks.find((row) => row.id === taskId);
    if (task === undefined) return refused({ kind: "task-gone" });
    if (writes === null || mateProjectId === undefined)
      return refused({ kind: "board-unwritable" });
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
    // An answer that never came may still be a take: HQ may have given the Mate the task. The crew
    // keeps it then, since a crew that let go would leave the Mate's main conversation to start a
    // taken task too; what HQ holds shows once the Board is read again.
    if (taken.kind === "refused") await letGo(taskId);
    return refused({ kind: "board", words: taken.words });
  };
  return {
    tasks: tasks.map((task) => ({ id: task.id, title: task.title })),
    give,
  };
}
