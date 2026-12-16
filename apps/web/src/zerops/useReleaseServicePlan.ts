import {
  hqReleaseReview,
  releaseReviewOwner,
  type HqReleaseReview,
} from "@t3tools/client-runtime/data";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import { Atom } from "effect/reactivity";
import { useEffect, useState } from "react";
import {
  useAccountDataOptional,
  useAccountOrgId,
  useDetailDemand,
  useProjection,
} from "./ZeropsAccountData";
import { useTabShown } from "./browserSignals";
import type { ZeropsProjectFlow } from "./projectFlows";
import { REVIEW_SETTLED, reviewRound, type ReviewRound } from "./releaseReviewRound.logic";
import { useHeldForKey } from "./useHeldFor";

const PENDING = Atom.make<HqReleaseReview>({ kind: "pending" });

/**
 * HQ's review of a release to a Zerops production: what it creates and deploys there. Only the
 * review reads Production's services (navigation names none), so the release waits for it while
 * its gate allows; a Git production has its preflight instead. The review asked is always of the
 * request the group makes now (`releaseReviewId`); `again` reads the group afresh first, as the
 * sheet does itself where HQ says the group moved under the review (`reviewRound`).
 */
export function useReleaseServicePlan(
  /** The application's flow; `undefined` while it is not read: nothing is asked. */
  flow: ZeropsProjectFlow | undefined,
  tag: string | undefined,
  reviewing: boolean,
  candidate: string | null | undefined,
  /**
   * Who production is for, where the person answered it: HQ shapes what it creates by it. Absent,
   * HQ follows the answer it keeps on production.
   */
  shape?: ProductionShape,
) {
  const account = useAccountDataOptional();
  const orgId = useAccountOrgId();
  const offer = flow?.release;
  const required = reviewing && offer !== undefined && offer.git === undefined;
  const owner =
    flow !== undefined &&
    offer !== undefined &&
    required &&
    offer.groupHead !== undefined &&
    tag !== undefined &&
    candidate != null
      ? releaseReviewOwner({
          appId: flow.groupId,
          request: {
            tag,
            candidateKey: candidate,
            groupHead: offer.groupHead,
            entries: offer.entries
              .map(({ service, commit }) => ({ service, sha: commit }))
              .toSorted((a, b) => a.service.localeCompare(b.service)),
            ...(shape === undefined ? {} : { productionShape: shape }),
            ...(offer.releaseTarget === undefined
              ? {}
              : {
                  target: "zerops" as const,
                  releaseTarget: offer.releaseTarget,
                }),
          },
        })
      : null;
  useDetailDemand("hqReleaseReview", undefined, owner);
  const view = useProjection(
    hqReleaseReview,
    orgId === null || owner === null ? null : { orgId, owner },
    PENDING,
  );
  const [round, setRound] = useState<ReviewRound>(REVIEW_SETTLED);
  const step = reviewRound({ owner, view, round });
  if (step.round !== round) setRound(step.round);
  const appId = flow?.groupId;
  // The group read afresh, whole: the Work that names the candidate, the detail that names the heads.
  useEffect(() => {
    if (round.kind !== "rereading") return;
    let following = true;
    void (
      account === null || appId === undefined
        ? Promise.resolve([false])
        : Promise.all([
            account.readAfresh({ family: "hqAppWork", ownerId: appId }),
            account.readAfresh({ family: "hqAppDetail", ownerId: appId }),
          ])
    ).then((read) => {
      if (following)
        setRound(read.every(Boolean) ? { kind: "read" } : { kind: "unread", of: round.of });
    });
    return () => {
      following = false;
    };
  }, [account, appId, round]);
  // Then the review of the request that group makes, asked afresh: held answers are no answer.
  useEffect(() => {
    if (round.kind !== "asked" || round.answered) return;
    let following = true;
    void (
      account?.readAfresh({ family: "hqReleaseReview", ownerId: round.of }) ??
      Promise.resolve(false)
    ).then(() => {
      if (following) setRound({ ...round, answered: true });
    });
    return () => {
      following = false;
    };
  }, [account, round]);
  const shown = step.shown;
  return {
    required,
    /** Whether HQ is asked at all: no version to review under asks nothing. */
    asked: owner !== null,
    view: shown,
    request: shown.kind === "ready" ? shown.request : undefined,
    again: () => setRound({ kind: "rereading", of: owner }),
  };
}

/** How long the review has waited for HQ's plan, as the person saw it wait. */
export type ReleasePlanWait = "started" | "working" | "late";

/** After this the wait says what HQ's review reads. */
const WORKING_MS = 4_000;
/** The read's own deadline (`STREAM_POLICY.baselineTimeoutMs`): past it HQ is asked again. */
const LATE_MS = 20_000;
/** The review's own: past it the wait is over, whatever is still asked behind it. */
const EXPIRED_MS = 45_000;

/**
 * The wait for HQ's plan, counted while the tab is shown: what it says after a while, past the
 * read's deadline, and where the review stops waiting. `restart` begins it anew, on Try again.
 */
export function useReleasePlanWait(waiting: boolean): {
  readonly stage: ReleasePlanWait | "expired";
  readonly restart: () => void;
} {
  const shown = useTabShown();
  const [round, setRound] = useState(0);
  const stretch = waiting && shown ? `wait:${String(round)}` : null;
  const working = useHeldForKey(stretch, WORKING_MS);
  const late = useHeldForKey(stretch, LATE_MS);
  const expired = useHeldForKey(stretch, EXPIRED_MS);
  return {
    stage: expired ? "expired" : late ? "late" : working ? "working" : "started",
    restart: () => setRound((before) => before + 1),
  };
}
