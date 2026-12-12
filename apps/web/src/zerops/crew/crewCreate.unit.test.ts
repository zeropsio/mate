import { expect, it } from "vite-plus/test";

import { type CrewCreateApplied, createCrewOn } from "./crewCreate";

/** A Mate's crew homes as a Create leaves them, its Apply answered `applied`. */
async function homesAfter(applied: CrewCreateApplied) {
  const homes = new Set(["crew5"]);
  const made = await createCrewOn({
    write: async () => {
      homes.add("crew6");
      return "crew6";
    },
    apply: async () => applied,
    remove: async (crewId) => {
      homes.delete(crewId);
    },
  });
  return { made, homes: [...homes] };
}

// witness: apps/web/src/zerops/crew/crewCreate.ts | if (applied === "refused") await mate.remove(made); → if (applied === "unanswered") await mate.remove(made);
it("CW-CREATE-REFUSED: A Create crew whose Apply the Mate refused leaves no home behind; one the Mate made, or never answered, keeps its home; breaks: a refused Create leaves a crew that never stood on the Mate, which its cards and Board then take for its crew", async () => {
  expect([
    await homesAfter("refused"),
    await homesAfter("made"),
    await homesAfter("unanswered"),
  ]).toEqual([
    { made: null, homes: ["crew5"] },
    { made: "crew6", homes: ["crew5", "crew6"] },
    { made: null, homes: ["crew5", "crew6"] },
  ]);
});
