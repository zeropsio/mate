import {
  ALL_IN,
  ASKS,
  AT_WORK,
  BEGUN,
  CHECKS_RUN,
  ONE_ENDED,
  SMALL,
} from "./crew-at-task.fixtures";
import { CARD, FRAME, run, RUNS } from "./crew-task.fixtures";
import { CrewTwoPlacesScene } from "./crew-two-places.fixtures";
import states from "./crew-two-places.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: CrewTwoPlacesScene,
  frame: "page",
  states: {
    "two-setup": { card: CARD.making, now: FRAME.reader.now },
    "two-planning": { card: CARD.planning, now: FRAME.reader.now },
    "two-plan": { card: { run: run("plan") } },
    "two-begun": { card: { run: BEGUN } },
    "two-small": { card: { run: SMALL } },
    "two-building": { card: CARD.building },
    "two-seven": { card: { run: AT_WORK } },
    "two-one-ended": { card: { run: ONE_ENDED } },
    "two-checks": { card: { run: CHECKS_RUN } },
    "two-long": { card: { run: run("long") } },
    "two-question": { card: { run: ASKS } },
    "two-held": { card: { run: run("held") } },
    "two-paused": { card: { run: run("paused") } },
    "two-wrapping": { card: { run: ALL_IN } },
    "two-between-turns": { card: { run: { ...ALL_IN, working: new Set<string>(), doing: {} } } },
    "two-review": { card: CARD.review, now: FRAME.reader.now },
    "two-broke": { card: { run: run("heldAll") } },
    "two-stuck": { card: { run: RUNS.cantStart } },
    "two-ended": { card: CARD.stoppedInDraft },
  },
});
