import { expect, it } from "vite-plus/test";

import { putBackStanding } from "./composerTask";

const working = { kind: "working", verb: "task-put" } as const;

// witness: apps/web/src/zerops/composerTask.ts |   if (put.kind === "done") →   if (put.kind !== "idle")
it("CDS-PUT-BACK-MOVES: Put back in line moves its sheet to the task it made only once the Board holds it, and stands under way until then; breaks: the sheet opens a task the Board does not hold yet, or the press rests mid-put and a second press makes a duplicate", () => {
  expect([
    putBackStanding({ kind: "idle" }, null),
    putBackStanding(working, null),
    // HQ answered the task it made; the Board's read after the answer has not landed.
    putBackStanding(working, "task-wren"),
    putBackStanding({ kind: "done", verb: "task-put" }, null),
    putBackStanding({ kind: "done", verb: "task-put" }, "task-wren"),
    putBackStanding({ kind: "failed", words: "The Board is full." }, null),
  ]).toEqual([
    { kind: "rests" },
    { kind: "pressed", put: working },
    { kind: "pressed", put: working },
    { kind: "pressed", put: working },
    { kind: "made", taskId: "task-wren" },
    { kind: "pressed", put: { kind: "failed", words: "The Board is full." } },
  ]);
});
