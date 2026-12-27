/**
 * The crew of a Draft, as its card and its sheet name it: the Mate's crew whose last run worked in
 * it, its lead and its builders, at work there or done.
 */
import type { CrewSnapshot, Crewmate } from "@t3tools/contracts";

import type { ProcessCrew, ProcessMate } from "../work/processSteps.ts";
import { crewRunWorkOf } from "./crewPieceStands.ts";
import { crewRunActive } from "./crewRunStanding.ts";

const processMate = (crewmate: Pick<Crewmate, "handle" | "displayName" | "tint">): ProcessMate => ({
  id: crewmate.handle,
  name: crewmate.displayName,
  tint: crewmate.tint,
});

/** The crew as a work's card heads it: its name, its lead and its builders. */
export function crewOf(snapshot: Pick<CrewSnapshot, "crew" | "crewmates">): ProcessCrew {
  const lead = snapshot.crewmates.find((row) => row.kind === "lead");
  return {
    name: snapshot.crew?.name ?? "",
    lead: lead === undefined ? undefined : processMate(lead),
    builders: snapshot.crewmates.filter((row) => row.kind === "writer").map(processMate),
  };
}

/**
 * The crew of each Draft a crew's last run worked in, by its number, whichever of the Mate's crews
 * it was: while the run is on (`crewRunActive`: running, paused or finishing) it names its run
 * (`ProcessCrew.run`), its next landing changing the Draft; once it ended (finished or stopped)
 * it names what it built there (`ProcessCrew.built`), the Draft's history. A start under way in a
 * Draft (`CrewSnapshot.starting`: its copies still being made or brought to the Draft's code), or
 * one waiting up next behind another crew's turn (`CrewSnapshot.upNext`), names its run there too,
 * from the press on: its run lands into that Draft once it begins. A Draft no run named has none:
 * its Mate's alone. The Mate's own digest reads the same fact (`runsInDrafts`).
 */
export function crewsInDrafts(
  crews: ReadonlyArray<CrewSnapshot>,
  environmentId: string,
): ReadonlyMap<number, ProcessCrew> {
  const drafts = new Map<number, ProcessCrew>();
  for (const snapshot of crews) {
    if (snapshot.crew === null) continue;
    const { run, crewId } = snapshot;
    const number = run?.draft?.number;
    if (run !== null && number !== undefined) {
      drafts.set(
        number,
        crewRunActive(run)
          ? { ...crewOf(snapshot), run: { environmentId, crewId } }
          : {
              ...crewOf(snapshot),
              built: {
                pieces: crewRunWorkOf(snapshot, run).count?.inCode ?? null,
                environmentId,
                crewId,
              },
            },
      );
    }
    // Its next run, still starting or up next, outranks the last one's history in the same Draft.
    const starting = snapshot.starting?.draft?.number ?? snapshot.upNext?.draft?.number;
    if (starting !== undefined) {
      drafts.set(starting, { ...crewOf(snapshot), run: { environmentId, crewId } });
    }
  }
  return drafts;
}
