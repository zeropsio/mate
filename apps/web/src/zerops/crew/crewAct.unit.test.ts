import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import type { CrewCommand, CrewSnapshot, CrewTask } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { type CrewCommandPress, crewCommandKey, crewPressState } from "./crewAct";

const FIXTURE = crewSnapshotFixture();
const PLAN = new Set(["task-12", "task-13"]);

/** The crew's record with the plan's rows in `state`. */
const recordWith = (state: CrewTask["state"]): CrewSnapshot => ({
  ...FIXTURE,
  board: {
    tasks: FIXTURE.board.tasks.map((task) => (PLAN.has(task.id) ? { ...task, state } : task)),
  },
});

const pressOf = (command: CrewCommand, taken: boolean): CrewCommandPress => ({
  key: crewCommandKey(command),
  command,
  pressedAt: 1_000,
  taken,
  failure: null,
});

const accept: CrewCommand = { _tag: "planAccept", taskIds: ["task-12", "task-13"] };

/** The press's stage on the record, or `ended` once it no longer stands. */
const stageOf = (press: CrewCommandPress, record: CrewSnapshot) =>
  crewPressState(press, record)?.stage ?? "ended";

// witness: apps/web/src/zerops/crew/crewAct.ts |   if (press.taken && crewPressShown(press.command, snapshot)) return null; →   if (press.taken) return null;
it("CW-PLAN-ACCEPT-HELD: A plan's Accept stays under way from the press through the crew's answer until the crew's record shows its plan taken, then ends, with no other state between; a press of any other command ends on the answer; breaks: the card draws the plan and its Accept again between the answer and the feed, a flash before the work", () => {
  const proposed = recordWith("proposed");
  const queued = recordWith("queued");
  const resume: CrewCommand = { _tag: "resume", runId: "run-1" };
  expect([
    stageOf(pressOf(accept, false), proposed),
    stageOf(pressOf(accept, true), proposed),
    stageOf(pressOf(accept, true), queued),
    stageOf(pressOf(resume, true), proposed),
  ]).toEqual(["working", "working", "ended", "ended"]);
});
