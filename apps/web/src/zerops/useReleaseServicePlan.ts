import { workForRelease } from "@t3tools/client-runtime/zerops/work/mergedGate";
import {
  hqReleaseReview,
  releaseReviewOwner,
  type HqReleaseReview,
  type ReadAfresh,
} from "@t3tools/client-runtime/data";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import { Atom } from "effect/reactivity";
import { createElement, useEffect, useRef, useState } from "react";
import {
  useAccountDataOptional,
  useAccountOrgId,
  useDetailDemand,
  useProjection,
} from "./ZeropsAccountData";
import { useTabShown } from "./browserSignals";
import { releaseVersionField } from "@t3tools/client-runtime/zerops";
import { useHeldHqAppDetail } from "./useHqAppDetail";
import { useAppWork } from "./useAppWork";
import { useProjectRelease } from "./projectDoor";
import { useCompactProjectFlows, type ZeropsProjectFlow } from "./projectFlows";
import {
  REVIEW_SETTLED,
  reviewRound,
  reviewAfterPress,
  roundAfterReads,
  type ReviewRound,
} from "./releaseReviewRound.logic";
import { useHeldForKey } from "./useHeldFor";

const PENDING = Atom.make<HqReleaseReview>({ kind: "pending" });

function reviewOwner(
  flow: ZeropsProjectFlow | undefined,
  tag: string | undefined,
  candidate: string | null | undefined,
  shape?: ProductionShape,
) {
  const offer = flow?.release;
  return flow !== undefined &&
    offer !== undefined &&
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
          ...(offer.git !== undefined
            ? { target: "git" as const, releaseTarget: offer.git.attachment }
            : offer.releaseTarget === undefined
              ? {}
              : { target: "zerops" as const, releaseTarget: offer.releaseTarget }),
        },
      })
    : null;
}

export function ReleaseAhead({ groupId }: { readonly groupId: string }) {
  const shown = useTabShown();
  const { offered, mayRelease } = useProjectRelease(groupId);
  return shown && offered && mayRelease ? createElement(PreparedReview, { groupId }) : null;
}

function PreparedReview({ groupId }: { readonly groupId: string }) {
  const { flows } = useCompactProjectFlows([groupId]);
  const flow = flows.get(groupId);
  const production = flow?.environmentInputs.some(
    (entry) => entry.tier === "production" && entry.target.kind === "zerops",
  );
  const appId = production ? groupId : null;
  useDetailDemand("hqAppDetail", undefined, appId);
  const detail = useHeldHqAppDetail(appId);
  const marker = detail.live ? detail.releasePrepared : null;
  const work = useAppWork(marker == null ? null : appId);
  const suggestion = flow?.release.suggestion;
  const release = workForRelease(
    work.answer?.release,
    suggestion,
    flow?.release.summaryRead === "pending",
  );
  const version =
    flow === undefined || suggestion === undefined
      ? undefined
      : releaseVersionField(
          suggestion.slice(1),
          flow.releases.map((entry) => entry.tag),
        );
  const owner =
    version?.error === undefined && marker?.candidateKey === release?.candidate
      ? reviewOwner(flow, version?.tag, release?.candidate)
      : null;
  const demand = useAccountDataOptional()?.demandDetail;
  const candidateKey = marker?.candidateKey;
  const readAt = marker?.readAt;
  useEffect(() => {
    if (owner === null || candidateKey === undefined || readAt === undefined) return;
    return demand?.({
      family: "hqReleaseReview",
      ownerId: owner,
      review: { candidateKey, readAt },
    });
  }, [candidateKey, demand, owner, readAt]);
  return null;
}

/**
 * HQ's review of a release: what it creates and deploys in a Zerops production, and for a Git one
 * each repository checked against its remote branch. Only the review reads either (navigation names
 * neither), so the release waits for it while its gate allows. The review asked is always of the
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
  first?: { readonly shape: ProductionShape | undefined },
) {
  const account = useAccountDataOptional();
  const orgId = useAccountOrgId();
  const offer = flow?.release;
  const required = reviewing && offer !== undefined;
  const owner = required ? reviewOwner(flow, tag, candidate, first?.shape) : null;
  const demand = account?.demandDetail;
  const [round, setRound] = useState<ReviewRound>(REVIEW_SETTLED);
  const opening = first === undefined && round.kind !== "asked";
  useEffect(() => {
    if (owner === null) return;
    return demand?.({
      family: "hqReleaseReview",
      ownerId: owner,
      ...(opening ? { review: "open" as const } : {}),
    });
  }, [demand, opening, owner]);
  const view = useProjection(
    hqReleaseReview,
    orgId === null || owner === null ? null : { orgId, owner },
    PENDING,
  );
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
  // Keep the steps that the person filled in until they close the sheet.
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
    refused: (code: string | undefined) => {
      const next = reviewAfterPress(owner, code);
      if (next === undefined) return false;
      setRounds((before) => before + 1);
      setRound(next);
      return true;
    },
    again: () => {
      setRounds((before) => before + 1);
      setRound({ kind: "rereading", of: owner, pressed: true });
    },
  };
}

/** How long the review has waited for HQ's plan, as the person saw it wait. */
export type ReleasePlanWait = "started" | "working";

/** After this the wait says what HQ's review reads. */
const WORKING_MS = 4_000;
/** The review's own: past it the wait is over, whatever is still asked behind it. */
const RELEASE_PLAN_WAIT_MS = 45_000;

/**
 * The wait for HQ's plan, counted while the tab is shown: what it says after a while
 * and where the review stops waiting. Another `key` (the plan's `waitKey`: a new
 * request, or a round that reads the group again) begins it anew.
 */
export function useReleasePlanWait(waiting: boolean, key: string): ReleasePlanWait | "expired" {
  const shown = useTabShown();
  const stretch = waiting && shown ? `wait:${key}` : null;
  const working = useHeldForKey(stretch, WORKING_MS);
  const expired = useHeldForKey(stretch, RELEASE_PLAN_WAIT_MS);
  return expired ? "expired" : working ? "working" : "started";
}
