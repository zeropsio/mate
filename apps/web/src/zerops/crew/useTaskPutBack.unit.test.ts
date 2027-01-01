import { expect, it } from "vite-plus/test";

import { taskPutBackOf } from "./useTaskPutBack";

// witness: apps/web/src/zerops/crew/useTaskPutBack.ts | if (writes === null || tasks === undefined) return null; → if (writes === null) return null;
it("CW-PUTBACKREAD: Put back waits until the Board is read and then sends the state it showed; breaks: a press on a page still loading says the task changed", async () => {
  const sent: Array<ReadonlyArray<unknown>> = [];
  const writes: Parameters<typeof taskPutBackOf>[0] = {
    release: (...args) => {
      sent.push(args);
      return Promise.resolve({ kind: "done" });
    },
  };
  expect(taskPutBackOf(writes, undefined)).toBeNull();
  expect(taskPutBackOf(null, {})).toBeNull();
  const back = taskPutBackOf(writes, { "task-1": { basis: "basis-1" } });
  expect(await back?.("task-1")).toBeNull();
  expect(sent).toEqual([["task-1", "basis-1"]]);
});

// witness: apps/web/src/zerops/crew/useTaskPutBack.ts | take === undefined ? tasks[taskId]?.basis : String(take) → tasks[taskId]?.basis
it("CW-PUTBACKTAKE: Put back on a crew's Up next names the take that crew holds, not the one the Board shows by then; breaks: it puts back the task somebody else has taken since", async () => {
  const sent: Array<ReadonlyArray<unknown>> = [];
  const back = taskPutBackOf(
    {
      release: (...args) => {
        sent.push(args);
        return Promise.resolve({ kind: "refused", words: "Nina has it now." });
      },
    },
    { "task-1": { basis: "42" } },
  );
  expect(await back?.("task-1", 41)).toBe("Nina has it now.");
  expect(sent).toEqual([["task-1", "41"]]);
});
