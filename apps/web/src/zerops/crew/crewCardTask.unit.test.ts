import { expect, it } from "vite-plus/test";

import { crewCardTask } from "./crewCardTask";

// witness: apps/web/src/zerops/crew/crewCardTask.ts |   return named !== undefined && taken.includes(named) ? named : (chapter?.taskId ?? null); →   return named !== undefined ? named : (chapter?.taskId ?? null);
it("CW-FENCETASK: A crew card's Start is for the Board task its fence names where that task was taken into the card's conversation, also outside the task's chapter, and a task the fence names that was not taken there gives way to the chapter's; breaks: a crew asked in chat to do a taken task runs without it while its work merges as a second change, or a run holds a task nobody took into that conversation", () => {
  const chapter = { taskId: "task-7" };
  const taken = ["task-3", "task-7"];
  expect([
    crewCardTask("task-3", taken, null),
    crewCardTask("task-3", taken, chapter),
    crewCardTask("task-9", taken, chapter),
    crewCardTask("task-9", taken, null),
    crewCardTask(undefined, taken, chapter),
  ]).toEqual(["task-3", "task-3", "task-7", null, "task-7"]);
});
