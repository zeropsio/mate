import { CrewRefusalReason, type CrewTakeRefused } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewNotTakenLine } from "./phrases.ts";

// witness: packages/client-runtime/src/zerops/crew/phrases.ts | NOT_TAKEN[reason]; → NOT_TAKEN.unknown;
it("CA-NOTTAKEN: The line on a task its named crew did not take names the crew, the one crewmate and thing that changed, and who does it instead, with a plain reason of its own for every refusal; breaks: a person reads the engine's words, three things that may have changed, or the same sentence whatever went wrong", () => {
  const line = (refused: CrewTakeRefused) => crewNotTakenLine(refused, "Ada");
  expect(
    line({
      crew: "Color crew",
      reason: "login-needs-fresh",
      about: { what: "login", crewmate: "Dev" },
    }),
  ).toBe(
    "Color crew didn't take this: Dev's login changed since the crew was set up. Ada does it alone.",
  );
  const reasons = CrewRefusalReason.literals.map((reason) => line({ crew: "Color crew", reason }));
  expect(new Set(reasons).size).toBe(reasons.length);
  // A newer Mate's thing falls back to its reason.
  expect(line({ crew: "Color crew", reason: "off-main", about: { what: "unknown" } })).toBe(
    line({ crew: "Color crew", reason: "off-main" }),
  );
});
