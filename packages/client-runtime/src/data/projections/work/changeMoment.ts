/**
 * The one moment a change of a Mate's work reading stands at, as its card and its mark derive it:
 * its standing line (`changeStandingLine`) and its process (`changeWorkProcess`).
 *
 * @module data/projections/work/changeMoment
 */
import { type ChangeStandingLine, changeStandingLine } from "../../../zerops/mateNextStep.ts";
import { changeWorkProcess } from "../../../zerops/work/changeWork.ts";
import type { WorkProcess } from "../../../zerops/work/processSteps.ts";
import type { WorkChange, WorkReading } from "./index.ts";

/** The moment names no time: HQ's own times stay as it said them. */
const UNTOLD = (iso: string) => iso;

export interface ChangeMoment {
  readonly change: WorkChange;
  readonly line: ChangeStandingLine;
  readonly process: WorkProcess;
}

/** `undefined` where HQ lists the change nowhere or it has no steps. */
export function changeMomentOf(reading: WorkReading, own: number): ChangeMoment | undefined {
  const change = reading.changes.find(({ number }) => number === own);
  if (change === undefined) return undefined;
  const reader = {
    mateName: reading.mate.name,
    mate: reading.mate,
    userId: reading.userId,
    person: (userId: string) => reading.people[userId],
    clock: UNTOLD,
  };
  const { releases, ...facts } = change;
  const line = changeStandingLine(
    { ...facts, liveTag: releases?.live?.tag },
    reader,
    reading.placement,
  );
  if (line === undefined) return undefined;
  const { process } = changeWorkProcess(
    change,
    { step: line.step, people: line.people, presses: line.presses },
    reader,
    {
      ladder: reading.placement.ladder,
      atWork: change.atWork,
      crew: change.crew,
      merging: change.ending,
    },
  );
  return process === null ? undefined : { change, line, process };
}
