/**
 * A crew piece's moment as the process block reads it (`processSteps`' `piece`), from the verdict
 * its review already reached (`crewTaskReview`): still being built, built and waiting for the
 * reader's Accept, or in its Mate's code. A verdict the block draws no step for (a clash, failing
 * checks, work on its way in, dropped) has no moment: its sheet says it in its own words under Now.
 */
import type { ReviewVerdict } from "../reviewVerdict.ts";

export function pieceAt(
  state: ReviewVerdict["state"],
  { offered }: { readonly offered: boolean },
): "building" | "review" | "done" | undefined {
  if (state === "landed") return "done";
  if (state === "land-now") return "building";
  if ((state === "land-review" || state === "land-ready") && offered) return "review";
  return undefined;
}
