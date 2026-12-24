import type { HqProblem } from "@t3tools/shared/hqProblems";
/** A creation plan authorizes approval only after the current demanded review answered. */
import type { CreateReleaseRequest, ReleaseServicePlan } from "@t3tools/shared/hqRelease";
import { releaseReviewId, releaseReviewScope } from "../families/hqReleaseReview.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
export type HqReleaseReview =
  | { readonly kind: "pending" }
  | {
      readonly kind: "ready";
      readonly plan: ReleaseServicePlan;
      readonly request: CreateReleaseRequest;
    }
  | {
      readonly kind: "failed";
      readonly reason: string;
      /** HQ's reason code for the refusal (`candidate_moved`), where it named one. */
      readonly refusal?: string | undefined;
      readonly problems?: ReadonlyArray<HqProblem> | undefined;
      /** HQ answered no (a refusal it does not retry), not an outage it may still answer. */
      readonly refused?: true | undefined;
      /** Nobody answered (a lost connection, HQ slow or away): the data layer asks again by itself. */
      readonly unanswered?: true | undefined;
    };
export const hqReleaseReview: Projection<
  { readonly orgId: string; readonly owner: string },
  HqReleaseReview
> = {
  name: "hqReleaseReview",
  keyOf: ({ orgId, owner }) => releaseReviewScope(orgId, owner),
  derive: (read, { orgId, owner }) => {
    const scope = releaseReviewScope(orgId, owner);
    const stream = read.stream(scope);
    const fact = read.fact("hqReleaseReview", releaseReviewId(orgId, owner));
    if (stream.fault !== null)
      return {
        kind: "failed",
        reason: stream.fault.message,
        refusal: stream.fault.reason,
        problems: stream.fault.problems,
        ...(stream.phase === "refused" ? { refused: true as const } : {}),
        ...(stream.fault.outcome === "transient" && stream.fault.problems === undefined
          ? { unanswered: true as const }
          : {}),
      };
    if (fact.kind === "known" && stream.phase === "live") return { kind: "ready", ...fact.value };
    return { kind: "pending" };
  },
  equals: sameValue,
};
