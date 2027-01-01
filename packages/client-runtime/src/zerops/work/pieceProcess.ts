/**
 * A crew piece's moment as its steps read it (`processSteps`' `piece`), from the verdict
 * its review already reached (`crewTaskReview`): still being built, checked, reviewed by its crew or
 * waiting for the reader's Accept, on its way in, or in its Mate's code. A verdict that draws no step
 * (a clash, failing checks, dropped) has no moment: its sheet says it in its own words under Now.
 */
import type { ReviewVerdict } from "../reviewVerdict.ts";
import type { PieceProcess } from "./processSteps.ts";

export function pieceAt(
  state: ReviewVerdict["state"],
  {
    offered,
    crewJudges,
    merging,
  }: {
    /** Its Accept is the reader's to press. */
    readonly offered: boolean;
    /** A crewmate judges it now. */
    readonly crewJudges: boolean;
    /** Its copy takes in what landed meanwhile, before its check; no press of the reader's. */
    readonly merging: boolean;
  },
): PieceProcess["at"] | undefined {
  if (state === "landed") return "done";
  if (state === "land-now") return "building";
  if (state === "land-check-running") return "checks";
  if (state === "landing") return merging ? "checks" : "goes-in";
  if ((state === "land-review" || state === "land-ready") && (offered || crewJudges))
    return "review";
  return undefined;
}
