/**
 * The crew that built a Draft, as its change card names it: the Mate's crew whose last run worked
 * in it, its lead and its builders.
 */
import type { CrewSnapshot, Crewmate } from "@t3tools/contracts";

import type { ProcessCrew, ProcessMate } from "../work/processSteps.ts";

const processMate = (crewmate: Pick<Crewmate, "handle" | "displayName" | "tint">): ProcessMate => ({
  id: crewmate.handle,
  name: crewmate.displayName,
  tint: crewmate.tint,
});

/** The crew as a work's card heads it: its name, its lead and its builders. */
function crewOf(snapshot: CrewSnapshot): ProcessCrew {
  const lead = snapshot.crewmates.find((row) => row.kind === "lead");
  return {
    name: snapshot.crew?.name ?? "",
    lead: lead === undefined ? undefined : processMate(lead),
    builders: snapshot.crewmates.filter((row) => row.kind === "writer").map(processMate),
  };
}

/**
 * The crew that built a Draft: of the Mate's crews, the one whose last run worked in it, by its
 * change's number; `undefined` for a Draft no crew's run names (a run that opened its own records
 * none).
 */
export function crewOfDraft(
  crews: ReadonlyArray<CrewSnapshot>,
  draft: { readonly number: number },
): ProcessCrew | undefined {
  const built = crews.find((snapshot) => {
    const worked = snapshot.run?.draft;
    return snapshot.crew !== null && worked !== undefined && worked.number === draft.number;
  });
  return built === undefined ? undefined : crewOf(built);
}
