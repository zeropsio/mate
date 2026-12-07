import type { MatePersona } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { personaChoices } from "../persona/PersonaPicker.logic";

// witness: apps/web/src/components/persona/PersonaPicker.logic.ts | if (persona?.template?.source === "org" && templateInUse === undefined) { → if (persona?.template?.source === "org" && templateInUse === undefined && org.state === "ready") {
it("CS+1: The composer list keeps the Mate's saved organization persona picked while the organization's templates are unread; breaks: the list opens with no persona picked until HQ answers", () => {
  const saved = {
    name: "House style",
    instructions: "Prefer short answers and include a reproduction.",
    template: { source: "org", id: "house-style", revision: 3 },
  } satisfies MatePersona;
  const list = personaChoices("Amos", saved, {
    state: "loading",
    orgName: "KRLS",
    templates: [],
    failure: null,
    mayWrite: false,
  });

  const organization = list.groups.find((group) => group.id === "org");
  expect(organization?.choices[0]).toEqual(list.active);
  expect(list.active.persona).toEqual(saved);
});
