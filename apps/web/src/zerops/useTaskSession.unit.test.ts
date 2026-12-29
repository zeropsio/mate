import { expect, it } from "@effect/vitest";

import { markDoneView } from "./useTaskSession";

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
