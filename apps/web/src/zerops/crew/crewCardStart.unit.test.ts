import { expect, it } from "vite-plus/test";

import { type CrewCardGiven, crewCardStarting } from "./crewCardStart";

const pressed = (fields: Partial<CrewCardGiven> = {}): CrewCardGiven => ({
  on: "offer",
  refusedAt: null,
  taken: false,
  ...fields,
});
const EARLIER = "2026-12-31T15:45:00.000Z";
const NOW = "2026-12-31T15:47:00.000Z";

// witness: apps/web/src/zerops/crew/crewCardStart.ts |   if (start === null || hold !== start.on) return false; →   if (start === null || start.taken || hold !== start.on) return false;
it("CW-START-HELD: The press that gives a task's card to a crew is under way from the press through the Mate's answer until the crew's record holds the card, or until the crew refuses the start anew, and an older refusal ends nothing; breaks: the card offers Create crew and start again between the Mate's answer and its crew's frame, and a second press starts the task twice", () => {
  expect([
    crewCardStarting(pressed(), "offer", null),
    crewCardStarting(pressed({ taken: true }), "offer", null),
    crewCardStarting(pressed({ taken: true }), "taken", null),
    crewCardStarting(pressed({ taken: true }), "upNext", null),
    crewCardStarting(pressed({ taken: true, refusedAt: EARLIER }), "offer", EARLIER),
    crewCardStarting(pressed({ taken: true, refusedAt: EARLIER }), "offer", NOW),
    crewCardStarting(null, "offer", null),
  ]).toEqual([true, true, false, false, true, false, false]);
});
