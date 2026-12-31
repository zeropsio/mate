/**
 * What a crew's run is made of: the one answer its Mate, the crew's card, the Crew tab, the Board
 * and HQ all say. A piece is a run's by the run it is stamped with (`TaskRecord.runId`), which its
 * making gives it, and `takeIntoRun` for one planned before the run or landed during it. A run
 * started again on what a stopped one left also has that one's pieces still open (`carriesOn`).
 *
 * Pure.
 *
 * @module crew/engine/runWork
 */
import type { CrewRunWork } from "@t3tools/contracts";
import { crewCountsAsPiece, crewOffPlan } from "@t3tools/shared/crewPieces";

import { tasksInOrder, type CrewState, type RunRecord, type TaskRecord } from "./state.ts";

/**
 * A piece an earlier run left open when `run` began, which it carries on: until it lands, and
 * after. It keeps its own run's stamp, which its kept attempts are named by. One the person gave
 * its builder with no run on is that builder's own.
 */
const carriesOn = (run: Pick<RunRecord, "startedAt">, task: TaskRecord): boolean =>
  (task.runId !== null || task.source === "lead") &&
  task.createdAt < run.startedAt &&
  !crewOffPlan(task.state) &&
  (task.state !== "landed" || (task.landedAt !== null && task.landedAt >= run.startedAt));

/** Everything of the run in the plan's order, its reviews and what was dropped included. */
export const tasksOfRun = (
  state: CrewState,
  run: Pick<RunRecord, "id" | "startedAt">,
): ReadonlyArray<TaskRecord> =>
  tasksInOrder(state).filter((task) => task.runId === run.id || carriesOn(run, task));

/** The run's pieces: those agreed to count, a review never does (`CrewRunWork`). */
export const runWorkOf = (
  state: CrewState,
  run: Pick<RunRecord, "id" | "startedAt">,
): CrewRunWork => {
  const tasks = tasksOfRun(state, run);
  const pieces = tasks.filter(
    (task) => crewCountsAsPiece(task) && (task.leftByStop === true || !crewOffPlan(task.state)),
  );
  const counted = pieces.filter((task) => task.state !== "proposed");
  return {
    run: run.id,
    tasks: tasks.map((task) => task.id),
    counted: counted.map((task) => task.id),
    done: counted.filter((task) => task.state === "landed").length,
    proposed: pieces.length - counted.length,
  };
};
