import { expect, it } from "@effect/vitest";

import { MATE_PLACES_INSTRUCTIONS } from "./matePlacesInstructions.ts";

// witness: apps/server/src/matePlacesInstructions.ts | that environment's *Ask for read access* → that environment's *Request access*
it("AW-READACCESS: An agent whose read of a stage or production is refused for want of access sends the person to that environment's *Ask for read access*, the label the client draws; breaks: the person is sent to a control Mate does not have, or to the Zerops dashboard, and never gets the read", () => {
  expect(MATE_PLACES_INSTRUCTIONS).toContain(
    "the project's page or its *Places* → that environment's *Ask for read access*",
  );
});

// witness: apps/server/src/matePlacesInstructions.ts | - An empty chat: the context indicator beside Send → - An empty chat: ask for a screenshot of the screen they are on
it("AW-NOSCREENSHOT: An agent asked where an empty chat is names the control the client draws and is never told to ask the person for a screenshot; breaks: the person is asked to photograph Mate for the Mate", () => {
  expect(MATE_PLACES_INSTRUCTIONS).toContain(
    "An empty chat: the context indicator beside Send → *Archive and start fresh*",
  );
  expect(MATE_PLACES_INSTRUCTIONS).not.toMatch(/screenshot/iu);
});
