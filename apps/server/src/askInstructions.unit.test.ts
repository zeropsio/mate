import { expect, it } from "vite-plus/test";

import { SCHEDULE_ASK_INSTRUCTIONS } from "./scheduleAskInstructions.ts";
import { crewCardText } from "./zerops/crew/crewCard.ts";

/** Words that have an agent run the tests in its turn, or open a change only once they pass. */
const TESTS_IN_TURN = /npm test|run the tests|when they pass|open a change when/i;

// witness: apps/server/src/scheduleAskInstructions.ts | update the dependencies to their latest compatible versions, commit, and hand the change over once; the repository's CI runs the tests on its pull request. → update the dependencies to their latest compatible versions, run the tests, and open a change when they pass.
it("AW-CITESTS: A crew's card and a schedule ask's instructions never have a builder's check or a scheduled brief run the tests, nor open a change once they pass: the repository's CI runs the tests, and a scheduled Mate hands its change over once; breaks: every proposed crew and schedule copies a test run into each agent's turn and holds the change until it passes", () => {
  expect(
    [crewCardText([], { changes: [], offMain: [], unread: [] }), SCHEDULE_ASK_INSTRUCTIONS].map(
      (text) => TESTS_IN_TURN.test(text),
    ),
  ).toEqual([false, false]);
});

// witness: apps/server/src/scheduleAskInstructions.ts | give the new one a name of its own → keep its name
it("AW-SCHEDULEFIX: A corrected schedule ask carries a name of its own and its message sends the person to Not now on the earlier card; breaks: both cards wait under one name, and a press on each makes two schedules", () => {
  expect(SCHEDULE_ASK_INSTRUCTIONS).toContain(
    "An ask never replaces an earlier one: when you correct one still waiting, give the new one a name of its own and tell the person to press Not now on the earlier card.",
  );
});
