import type { TaskWriteAnswer } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { giveCrewTask } from "./useCrewGive";

const start = {
  _tag: "start",
  stopAtUsagePercent: 80,
  landing: "lead",
  devGrant: true,
} as const;

const giveTo = (answer: TaskWriteAnswer) => {
  const takes: Array<ReadonlyArray<unknown>> = [];
  const to: Parameters<typeof giveCrewTask>[0] = {
    crewId: "crew2",
    tasks: [{ id: "task-1", wordsMark: "words" }],
    writes: {
      take: (...args) => {
        takes.push(args);
        return Promise.resolve(answer);
      },
    },
    mateProjectId: "mate-project",
  };
  return { to, takes };
};

// witness: apps/web/src/zerops/crew/useCrewGive.ts | const taken = await writes.take(taskId, mateProjectId, task.wordsMark, crew); → const taken = await writes.take(taskId, mateProjectId, task.wordsMark);
it("CW-ONECALL: Giving a task sends one Take to HQ naming the crew and its start, without a write to the Mate", async () => {
  const given = giveTo({ kind: "done" });
  expect(await giveCrewTask(given.to, "task-1", start)).toEqual({ given: true });
  expect(given.takes).toEqual([
    [
      "task-1",
      "mate-project",
      "words",
      { crewId: "crew2", start: { stopAtUsagePercent: 80, landing: "lead", devGrant: true } },
    ],
  ]);
});

// witness: apps/web/src/zerops/crew/useCrewGive.ts | { kind: "take-unanswered" }, → { kind: "board", words: taken.words },
it("CW-TAKE-CREW: A refused Take shows HQ's words and a lost answer leaves the crew's start unconfirmed", async () => {
  const refused = giveTo({ kind: "refused", words: "Taken already." });
  expect(await giveCrewTask(refused.to, "task-1", start)).toEqual({
    given: false,
    why: { kind: "board", words: "Taken already." },
  });
  const unanswered = giveTo({ kind: "unknown", words: "No answer." });
  expect(await giveCrewTask(unanswered.to, "task-1", start)).toEqual({
    given: false,
    why: { kind: "take-unanswered" },
  });
  expect([refused.takes.length, unanswered.takes.length]).toEqual([1, 1]);
});
