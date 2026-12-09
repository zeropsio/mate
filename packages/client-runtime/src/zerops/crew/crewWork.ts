/**
 * The crew that built a Draft, as its change card names it: the crew whose last run worked in it,
 * its lead and its builders.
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
 * The crew that built a Draft: the one whose last run worked in it, by its repository and number;
 * `undefined` for a Draft no run of the crew names (a run that opened its own records none).
 */
export function crewOfDraft(
  snapshot: CrewSnapshot,
  draft: { readonly repo: string; readonly number: number },
): ProcessCrew | undefined {
  const worked = snapshot.run?.draft;
  return snapshot.crew === null ||
    worked === undefined ||
    worked.repo !== draft.repo ||
    worked.number !== draft.number
    ? undefined
    : crewOf(snapshot);
}
