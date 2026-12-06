/**
 * *Give it a task*: the Board tasks the crew's Mate may take (the Board's `takeInto`, the one rule
 * its rows read too), and the press that hands one to the crew. Giving writes the task as the
 * crew's brief, starts a run for it from the Mate's main conversation (`from.task`, so the run
 * reports on that task), its title as the goal the lead is told to plan, and only then takes the
 * task into the Mate: the Mate hears a taken task a crew already holds as the crew's, never as a
 * turn of its main conversation too. While another of the Mate's crews works, the start waits as
 * this crew's Up next, and holds the task as well. Where HQ refuses the take, the crew lets the task
 * go again: its Up next dropped, or the run it started stopped.
 */
import { crewHoldOf } from "@t3tools/client-runtime/zerops/crew/crews";
import type { CrewCommand, EnvironmentId } from "@t3tools/contracts";
import {
  CREW_BRIEF_FILE,
  CREW_HOME_FILE,
  parseCrewHome,
  renderCrewHome,
} from "@t3tools/shared/crewHome";
import { useMemo } from "react";

import { useMateOfEnvironment } from "../accountEnvironments";
import { useBoardOffers, useMateMainConversation } from "../useBoardTasks";
import { useAppTaskSource, useBoardTaskWrites } from "../useTaskSourceSettings";
import { useAtomCommand } from "../../state/use-atom-command";
import { useMateAppId } from "../useTaskSession";
import { crewCommands } from "./crewCommands";
import { withBrief } from "./crewHome";
import type { UseCrewCommand } from "./useCrewCommand";

/** How a Give went: given, or not, with HQ's words where HQ did not take the task. */
export type CrewGiven =
  | { readonly given: true }
  | { readonly given: false; readonly words?: string };

export interface CrewGive {
  /** The Board's tasks this Mate may take, in the Board's order. */
  readonly tasks: ReadonlyArray<{ readonly id: string; readonly title: string }>;
  /** Hands the task to the crew with `start`'s values. */
  readonly give: (
    taskId: string,
    start: Extract<CrewCommand, { readonly _tag: "start" }>,
  ) => Promise<CrewGiven>;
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
  const runRead = useAtomCommand(crewCommands.snapshot, "zerops crew snapshot");
  const held = setting.state === "known" ? setting.held : null;
  const tasks = useMemo(
    () =>
      held === null || mateProjectId === undefined
        ? []
        : held.filter((task) => (offers?.tasks?.[task.id]?.takeInto ?? []).includes(mateProjectId)),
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
  const notGiven: CrewGiven = { given: false };
  const give: CrewGive["give"] = async (taskId, start) => {
    const task = tasks.find((row) => row.id === taskId);
    if (task === undefined || writes === null || mateProjectId === undefined) return notGiven;
    // The crew's card stands in the main conversation; without one there is nowhere to hold it.
    if (main === undefined) return notGiven;
    const files = await commands.readFiles();
    const definition = files === null ? undefined : parseCrewHome("crew", files.files).definition;
    if (definition === undefined) return notGiven;
    const brief = `${task.title}\n\n${task.brief ?? ""}`.trim();
    const written = renderCrewHome(withBrief(definition, task.title, `${brief}\n`)).filter(
      (file) => file.path === CREW_HOME_FILE || file.path === CREW_BRIEF_FILE,
    );
    if (!(await commands.writeFiles({ files: written }))) return notGiven;
    if ((await commands.send({ _tag: "briefSave", apply: "nextTurn" })) === null) return notGiven;
    const from = { conversationId: main, task: taskId };
    if ((await commands.send({ ...start, from, goal: task.title })) === null) return notGiven;
    const taken = await writes.take(taskId, mateProjectId);
    if (taken.kind === "done") return { given: true };
    // An answer that never came may still be a take: HQ may have given the Mate the task. The crew
    // keeps it then, since a crew that let go would leave the Mate's main conversation to start a
    // taken task too; what HQ holds shows once the Board is read again.
    if (taken.kind === "refused") await letGo(taskId);
    return { given: false, words: taken.words };
  };
  return {
    tasks: tasks.map((task) => ({ id: task.id, title: task.title })),
    give,
  };
}
