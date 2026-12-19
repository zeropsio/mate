/**
 * The crew of a Draft, as its card and its sheet name it: the Mate's crew whose last run worked in
 * it, its lead and its builders, at work there or done.
 */
import type { CrewSnapshot, Crewmate } from "@t3tools/contracts";

import type { ProcessCrew, ProcessMate } from "../work/processSteps.ts";
import { crewRunActive, crewRunPieceCount } from "./crewRunStanding.ts";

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
 * it names what it built there (`ProcessCrew.built`), the Draft's history. A Draft no run named
 * has none: its Mate's alone.
 */
export function crewsInDrafts(
  crews: ReadonlyArray<CrewSnapshot>,
  environmentId: string,
): ReadonlyMap<number, ProcessCrew> {
  const drafts = new Map<number, ProcessCrew>();
  for (const snapshot of crews) {
    const { run } = snapshot;
    const number = run?.draft?.number;
    if (snapshot.crew === null || run === null || number === undefined) continue;
    drafts.set(
      number,
      crewRunActive(run)
        ? { ...crewOf(snapshot), run: { environmentId, crewId: snapshot.crewId } }
        : {
            ...crewOf(snapshot),
            built: {
              pieces: crewRunPieceCount(snapshot.board.tasks, run).inCode,
              environmentId,
              crewId: snapshot.crewId,
            },
          },
    );
  }
  return drafts;
}
