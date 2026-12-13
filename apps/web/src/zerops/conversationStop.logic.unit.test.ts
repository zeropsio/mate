import { expect, it } from "vite-plus/test";

import { conversationStop, LATER_TURN_WORDS } from "./conversationStop.logic";

// witness: apps/web/src/zerops/conversationStop.logic.ts | return input.turnStopped ? NONE : MISSED; → return input.turnStopped ? STOPPED : STOPPED;
it("CDS-STOP-OUTCOME: Once nothing runs, a Stop pressed under a turn says one outcome: nothing beside a turn it stopped, whose head says so; Couldn't stop under a turn that finished first; Stopped for the work a turn left; breaks: a full answer stands under a Stopped notice", () => {
  const press = (turnOver: boolean) => ({ turnId: "t1", refused: null, turnOver });
  const outcome = (turnOver: boolean, working: boolean, turnStopped: boolean) =>
    conversationStop({
      press: press(turnOver),
      stopping: false,
      working,
      turnId: "t1",
      turnStopped,
    }).kind;
  expect({
    running: outcome(false, true, false),
    stoppedTurn: outcome(false, false, true),
    finishedFirst: outcome(false, false, false),
    leftWorkStopped: outcome(true, false, false),
    nextTurn: conversationStop({
      press: press(false),
      stopping: false,
      working: true,
      turnId: "t2",
      turnStopped: false,
    }).kind,
  }).toStrictEqual({
    running: "stopping",
    stoppedTurn: "none",
    finishedFirst: "missed",
    leftWorkStopped: "stopped",
    nextTurn: "none",
  });
});

// witness: apps/web/src/zerops/conversationStop.logic.ts | return input.working ? { kind: "refused", reason: LATER_TURN_WORDS } : NONE; → return NONE;
it("CDS-STOP-LATER-TURN: A Stop the Mate answered as naming a turn that had ended says, over the later turn's work, that nothing was stopped, and nothing once that work ends; breaks: a stale Stop reads as taken while the newer turn goes on", () => {
  const press = { turnId: "t1", refused: null, ended: true as const };
  const said = (working: boolean) =>
    conversationStop({ press, stopping: false, working, turnId: "t2", turnStopped: false });
  expect({ working: said(true), ended: said(false).kind }).toStrictEqual({
    working: { kind: "refused", reason: LATER_TURN_WORDS },
    ended: "none",
  });
});
