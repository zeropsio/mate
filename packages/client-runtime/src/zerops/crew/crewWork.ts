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
 * from the press on: its run lands into that Draft once it begins. Several crews may have worked in
 * one Draft: the one at work there names it, then one still to start, else the one whose run began
 * last. A Draft no run named has none: its Mate's alone. The Mate's own digest reads the same fact
 * (`runsInDrafts`).
 */
export function crewsInDrafts(
  crews: ReadonlyArray<CrewSnapshot>,
  environmentId: string,
): ReadonlyMap<number, ProcessCrew> {
  const drafts = new Map<number, ProcessCrew>();
  const named = crews
    .filter((snapshot) => snapshot.crew !== null)
    .toSorted((one, other) => (one.run?.startedAt ?? "").localeCompare(other.run?.startedAt ?? ""));
  // Each says over the ones before it: the runs that ended, the starts to come, the runs at work.
  for (const snapshot of named) {
    const { run, crewId } = snapshot;
    if (run?.draft == null || crewRunActive(run)) continue;
    drafts.set(run.draft.number, {
      ...crewOf(snapshot),
      built: {
        pieces: crewRunWorkOf(snapshot, run).count?.inCode ?? null,
        environmentId,
        crewId,
      },
    });
  }
  const worksIn = (snapshot: CrewSnapshot, number: number | undefined) => {
    if (number === undefined) return;
    drafts.set(number, {
      ...crewOf(snapshot),
      run: { environmentId, crewId: snapshot.crewId },
    });
  };
  for (const snapshot of named) {
    worksIn(snapshot, snapshot.starting?.draft?.number ?? snapshot.upNext?.draft?.number);
  }
  for (const snapshot of named) {
    if (crewRunActive(snapshot.run)) worksIn(snapshot, snapshot.run?.draft?.number);
  }
  return drafts;
}
