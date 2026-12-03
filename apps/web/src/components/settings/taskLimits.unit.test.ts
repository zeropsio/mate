import { expect, it } from "vite-plus/test";

import { taskLimitWrite } from "./taskSourcesSettings.logic.ts";

// witness: apps/web/src/components/settings/taskSourcesSettings.logic.ts | [field]: amount, → [field]: held[field],
it("TI2: A changed task limit is sent without Save", () => {
  const held = { minutes: 60, costUsd: 5, monthlyBudgetUsd: 50 };

  expect(taskLimitWrite(held, "minutes", "75")).toEqual({
    kind: "task-limits",
    limits: { minutes: 75, costUsd: 5 },
  });
  expect(taskLimitWrite(held, "costUsd", "")).toEqual({
    kind: "task-limits",
    limits: { minutes: 60, costUsd: null },
  });
  expect(taskLimitWrite(held, "monthlyBudgetUsd", "65")).toEqual({
    kind: "task-limits",
    limits: { minutes: 60, costUsd: 5, monthlyBudgetUsd: 65 },
  });
  expect(taskLimitWrite(held, "minutes", "060")).toBeNull();
});
