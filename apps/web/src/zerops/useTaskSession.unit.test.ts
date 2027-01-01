import { expect, it } from "@effect/vitest";

import { conversationTakes } from "./automatedMate.logic";
import { markDoneView, pressBasis } from "./useTaskSession";

const press = () => undefined;

// witness: apps/web/src/zerops/useTaskSession.ts | busy: own?.kind === "working", → busy: own !== undefined,
it("CDS-DONEREFUSED: A Mark done that HQ refused gives its press back and says HQ's words; breaks: the button spins until the row is closed", () => {
  const words = "Ben already marked this task done.";
  expect(markDoneView(press, { kind: "failed", verb: "task-done", words })).toEqual({
    press,
    busy: false,
    failure: words,
  });
});

// witness: apps/web/src/zerops/useTaskSession.ts | own?.kind === "failed" || own?.kind === "unresolved" ? own.words : null → own?.kind === "failed" ? own.words : null
it("CDS-DONEUNANSWERED: A Mark done without an answer says so and can be pressed again; breaks: a lost answer looks like nothing was pressed", () => {
  const words = "No answer. The Board updates once there is one.";
  expect(markDoneView(press, { kind: "unresolved", verb: "task-done", words })).toEqual({
    press,
    busy: false,
    failure: words,
  });
});

// witness: apps/web/src/zerops/useTaskSession.ts | action?.verb === "task-done" ? action : undefined → action
it("CDS-DONEOWN: The refusal of an earlier Stop or Take of the same task says nothing at Mark done; breaks: the row says a press failed that nobody made", () => {
  const words = "Only its taker can stop this task.";
  expect(markDoneView(press, { kind: "failed", verb: "task-stop", words }).failure).toBeNull();
  expect(markDoneView(press, { kind: "working", verb: "task-take" }).busy).toBe(false);
});

// witness: apps/web/src/zerops/useTaskSession.ts | take == null ? basis : String(take) → basis
it("CDS-CARDTAKE: Mark done and Put back name the take their card shows, and the Board's state only where the card names none; breaks: a press on an earlier take's card ends the newer one", () => {
  expect([pressBasis(41, "42"), pressBasis(undefined, "42"), pressBasis(null, "42")]).toEqual([
    "41",
    "42",
    "42",
  ]);
});

// witness: apps/web/src/zerops/automatedMate.logic.ts | if (message.taskTake === undefined) delete takes[message.taskId]; → if (message.taskTake === undefined) continue;
it("CDS-BRIEFTAKE: A conversation's task is of the take its newest brief came with, one still queued too, and of none once an older Mate's brief names none; breaks: the card of a task taken again presses for the take before", () => {
  const task = { kind: "board", title: "Opening hours", url: null } as never;
  const brief = (taskId: string, taskTake?: number) => ({
    role: "user",
    task,
    taskId,
    ...(taskTake === undefined ? {} : { taskTake }),
  });
  const said = { role: "user", taskId: "hours" };
  expect(
    conversationTakes([brief("hours", 41), brief("tips", 7), brief("hours", 42), said]),
  ).toEqual({ hours: 42, tips: 7 });
  expect(conversationTakes([brief("hours", 41), brief("hours")])).toEqual({});
});
