/**
 * *Give it a task*: the Board tasks the crew's Mate may take (the Board's `takeInto`, the one rule
 * its rows read too), and the press that hands one to the crew. Giving writes the task as the
 * crew's brief, starts a run for it from the Mate's main conversation (`from.task`, so the run
 * reports on that task), its title as the goal the lead is told to plan, and only then takes the
 * task into the Mate: the Mate hears a taken task a crew already holds as the crew's, never as a
 * turn of its main conversation too. While another of the Mate's crews works, the start waits as
 * this crew's Up next, and holds the task as well.
 */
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
import { useMateAppId } from "../useTaskSession";
import { withBrief } from "./crewHome";
import type { UseCrewCommand } from "./useCrewCommand";

export interface CrewGive {
  /** The Board's tasks this Mate may take, in the Board's order. */
  readonly tasks: ReadonlyArray<{ readonly id: string; readonly title: string }>;
  /** Hands the task to the crew with `start`'s values; `false` where a step was refused. */
  readonly give: (
    taskId: string,
    start: Extract<CrewCommand, { readonly _tag: "start" }>,
  ) => Promise<boolean>;
}

export function useCrewGive(environmentId: EnvironmentId, commands: UseCrewCommand): CrewGive {
  const appId = useMateAppId(environmentId);
  const offers = useBoardOffers(appId);
  const { setting } = useAppTaskSource("hqAppTasks", appId).read;
  const writes = useBoardTaskWrites(appId);
  const mateProjectId = useMateOfEnvironment(environmentId)?.projectId;
  const main = useMateMainConversation(environmentId);
  const held = setting.state === "known" ? setting.held : null;
  const tasks = useMemo(
    () =>
      held === null || mateProjectId === undefined
        ? []
        : held.filter((task) => (offers?.tasks?.[task.id]?.takeInto ?? []).includes(mateProjectId)),
    [held, mateProjectId, offers],
  );
  const give: CrewGive["give"] = async (taskId, start) => {
    const task = tasks.find((row) => row.id === taskId);
    if (task === undefined || writes === null || mateProjectId === undefined) return false;
    // The crew's card stands in the main conversation; without one there is nowhere to hold it.
    if (main === undefined) return false;
    const files = await commands.readFiles();
    const definition = files === null ? undefined : parseCrewHome("crew", files.files).definition;
    if (definition === undefined) return false;
    const brief = `${task.title}\n\n${task.brief ?? ""}`.trim();
    const written = renderCrewHome(withBrief(definition, task.title, `${brief}\n`)).filter(
      (file) => file.path === CREW_HOME_FILE || file.path === CREW_BRIEF_FILE,
    );
    if (!(await commands.writeFiles({ files: written }))) return false;
    if ((await commands.send({ _tag: "briefSave", apply: "nextTurn" })) === null) return false;
    const from = { conversationId: main, task: taskId };
    if ((await commands.send({ ...start, from, goal: task.title })) === null) return false;
    return (await writes.take(taskId, mateProjectId)) !== null;
  };
  return {
    tasks: tasks.map((task) => ({ id: task.id, title: task.title })),
    give,
  };
}
