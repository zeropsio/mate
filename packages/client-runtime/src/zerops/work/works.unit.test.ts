import { expect, it } from "vite-plus/test";
import { works } from "./works.ts";

// witness: packages/client-runtime/src/zerops/work/works.ts | const task = tasksById.get(change.task?.id ?? "") ?? tasksByChange.get(workChangeKey(change)); → const task = tasksById.get(change.task?.id ?? "");
it("WSA2: Every change keeps its own work row and shares its linked task's brief, with a separate row for each task that made no listed change", () => {
  const unstarted = { id: "queued" };
  const task = { id: "task", changeKeys: ["web#1", "docs#1"] };
  const other = { id: "other", changeKeys: ["shop#1"] };
  const one = { repository: "web", number: 1 };
  const two = { repository: "docs", number: 1 };
  const standalone = { repository: "web", number: 2 };
  const named = {
    repository: "shop",
    number: 1,
    task: { id: "task" },
  } as const;
  expect(works({ tasks: [unstarted], changes: [] })).toEqual([{ kind: "task", task: unstarted }]);
  expect(works({ tasks: [task], changes: [one] })).toEqual([{ kind: "change", task, change: one }]);
  expect(
    works({ tasks: [task, other, unstarted], changes: [one, two, standalone, named] }),
  ).toEqual([
    { kind: "change", task, change: one },
    { kind: "change", task, change: two },
    { kind: "change", task: null, change: standalone },
    { kind: "change", task, change: named },
    { kind: "task", task: other },
    { kind: "task", task: unstarted },
  ]);
});
