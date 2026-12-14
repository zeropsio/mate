/**
 * The crew that built a Draft, as its change card names it: the Mate's crew whose last run worked
 * in it, its lead and its builders.
 */
import type { CrewSnapshot, Crewmate } from "@t3tools/contracts";

import type { ProcessCrew, ProcessMate } from "../work/processSteps.ts";
import { crewRunActive } from "./crewRunStanding.ts";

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
 * change's number, else the one whose report leads to it (`builtBy`, `crewOfReportedDraft`: a run
 * on main whose work the Mate put in it); `undefined` for a Draft neither names.
 */
export function crewOfDraft(
  crews: ReadonlyArray<CrewSnapshot>,
  draft: { readonly number: number },
  builtBy?: string,
): ProcessCrew | undefined {
  const standing = crews.filter((snapshot) => snapshot.crew !== null);
  const built =
    standing.find((snapshot) => snapshot.run?.draft?.number === draft.number) ??
    (builtBy === undefined ? undefined : standing.find((snapshot) => snapshot.crewId === builtBy));
  return built === undefined ? undefined : crewOf(built);
}

/**
 * The crews whose runs work in a Draft now, by its number: a run on (`crewRunActive`: running,
 * paused or finishing) in a Draft lands its pieces there, so the Draft's next step is the crew's
 * until the run is finished or stopped. Each crew names its run (`ProcessCrew.run`).
 */
export function crewsAtWorkInDrafts(
  crews: ReadonlyArray<CrewSnapshot>,
  environmentId: string,
): ReadonlyMap<number, ProcessCrew> {
  const atWork = new Map<number, ProcessCrew>();
  for (const snapshot of crews) {
    const number = snapshot.run?.draft?.number;
    if (snapshot.crew === null || number === undefined || !crewRunActive(snapshot.run)) continue;
    atWork.set(number, { ...crewOf(snapshot), run: { environmentId, crewId: snapshot.crewId } });
  }
  return atWork;
}
