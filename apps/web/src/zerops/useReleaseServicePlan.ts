import {
  hqReleaseReview,
  releaseReviewOwner,
  type HqReleaseReview,
  type ReadAfresh,
} from "@t3tools/client-runtime/data";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import { Atom } from "effect/reactivity";
import { useEffect, useRef, useState } from "react";
import {
  useAccountDataOptional,
  useAccountOrgId,
  useDetailDemand,
  useProjection,
} from "./ZeropsAccountData";
import { useTabShown } from "./browserSignals";
import type { ZeropsProjectFlow } from "./projectFlows";
import {
  REVIEW_SETTLED,
  reviewRound,
  roundAfterReads,
  type ReviewRound,
} from "./releaseReviewRound.logic";
import { useHeldForKey } from "./useHeldFor";

const PENDING = Atom.make<HqReleaseReview>({ kind: "pending" });

/**
 * HQ's review of a release to a Zerops production: what it creates and deploys there. Only the
 * review reads Production's services (navigation names none), so the release waits for it while
 * its gate allows; a Git production has its preflight instead. The review asked is always of the
 * request the group makes now (`releaseReviewId`); `again` reads the group again first, as the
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
    // A release lists one service at least: an offer naming none has nothing to review (its gate says so).
    offer.entries.length > 0 &&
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
  /** Each round that reads the group again, the sheet's own or the person's: its wait starts anew. */
  const [rounds, setRounds] = useState(0);
  const step = reviewRound({ owner, view, round });
  if (step.round !== round) {
    if (step.round.kind === "rereading") setRounds((before) => before + 1);
    setRound(step.round);
  }
  const appId = flow?.groupId;
  // The group read again, whole: the Work that names the candidate, the detail that names the heads.
  useEffect(() => {
    if (round.kind !== "rereading") return;
    const stop = new AbortController();
    const options = { within: RELEASE_PLAN_WAIT_MS, signal: stop.signal };
    void (
      account === null || appId === undefined
        ? Promise.resolve<ReadonlyArray<ReadAfresh>>(["unanswered"])
        : Promise.all([
            account.readAfresh({ family: "hqAppWork", ownerId: appId }, options),
            account.readAfresh({ family: "hqAppDetail", ownerId: appId }, options),
          ])
    ).then((reads) => {
      if (!stop.signal.aborted) setRound(roundAfterReads(round, reads));
    });
    return () => stop.abort();
  }, [account, appId, round]);
  // The person's press on an unchanged request: its review asked again, held answers no answer.
  useEffect(() => {
    if (round.kind !== "asked" || round.answered) return;
    const stop = new AbortController();
    void (
      account?.readAfresh(
        { family: "hqReleaseReview", ownerId: round.of },
        { within: RELEASE_PLAN_WAIT_MS, signal: stop.signal },
      ) ?? Promise.resolve<ReadAfresh>("unanswered")
    ).then((read) => {
      if (!stop.signal.aborted) setRound(roundAfterReads(round, [read]));
    });
    return () => stop.abort();
  }, [account, round]);
  // Read again once the sheet closes, not under it: a review on its way takes the steps away.
  const closing = useRef<(() => void) | null>(null);
  useEffect(() => {
    const reread = closing;
    return () => reread.current?.();
  }, []);
  const shown = step.shown;
  return {
    required,
    /** Whether HQ is asked at all: no version to review under asks nothing. */
    asked: owner !== null,
    /** What a review not asked waits on, in words: the input its request still lacks. */
    waitingOn:
      !required || owner !== null
        ? undefined
        : offer.groupHead === undefined
          ? "the newest merged code"
          : candidate == null
            ? "the release to review"
            : tag === undefined
              ? "a version to release under"
              : offer.entries.length === 0
                ? "the parts production deploys"
                : undefined,
    /** The review asked, by its owner (its whole request); `null` where nothing is asked. */
    owner,
    view: shown,
    request: shown.kind === "ready" ? shown.request : undefined,
    /** The review's wait (`useReleasePlanWait`): another request or another round waits anew. */
    waitKey: `${owner ?? ""}#${String(rounds)}`,
    /** Production's vault was changed from the sheet: the review held of it names what it lacked. */
    vaultChanged: () => {
      if (account === null || owner === null) return;
      closing.current = () =>
        void account.readAfresh(
          { family: "hqReleaseReview", ownerId: owner },
          { within: RELEASE_PLAN_WAIT_MS },
        );
    },
    again: () => {
      setRounds((before) => before + 1);
      setRound({ kind: "rereading", of: owner, pressed: true });
    },
  };
}

/** How long the review has waited for HQ's plan, as the person saw it wait. */
export type ReleasePlanWait = "started" | "working" | "late";

/** After this the wait says what HQ's review reads. */
const WORKING_MS = 4_000;
/** The read's own deadline (`STREAM_POLICY.baselineTimeoutMs`): past it HQ is asked again. */
const LATE_MS = 20_000;
/** The review's own: past it the wait is over, whatever is still asked behind it. */
const RELEASE_PLAN_WAIT_MS = 45_000;

/**
 * The wait for HQ's plan, counted while the tab is shown: what it says after a while, past the
 * read's deadline, and where the review stops waiting. Another `key` (the plan's `waitKey`: a new
 * request, or a round that reads the group again) begins it anew.
 */
export function useReleasePlanWait(waiting: boolean, key: string): ReleasePlanWait | "expired" {
  const shown = useTabShown();
  const stretch = waiting && shown ? `wait:${key}` : null;
  const working = useHeldForKey(stretch, WORKING_MS);
  const late = useHeldForKey(stretch, LATE_MS);
  const expired = useHeldForKey(stretch, RELEASE_PLAN_WAIT_MS);
  return expired ? "expired" : late ? "late" : working ? "working" : "started";
}
