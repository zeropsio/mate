import type { AppWorkRead } from "@t3tools/client-runtime/data";
import { useAppWork } from "~/zerops/useAppWork";
import { useCallback, useMemo } from "react";
import { flowVerbKey, flowVerbLabel } from "@t3tools/client-runtime/zerops";
import type { ProductionStandingInput } from "@t3tools/client-runtime/zerops/work/placeLine";
import { useFlowVerbs } from "~/zerops/flowVerbs";
import { REVIEW_RELEASE_LABEL, useOpenReview } from "~/zerops/review";
import { Button } from "../ui/button";

/** The release the flow offers on a group, read the way the menu row reads it. */
export function useReleaseOffer(groupId: string, standing?: ProductionStandingInput): ReleaseOffer {
  return useReleaseOfferFromWork(groupId, useAppWork(groupId), standing);
}

export function useReleaseOfferFromWork(
  groupId: string,
  work: AppWorkRead,
  standing: ProductionStandingInput | undefined,
): ReleaseOffer {
  const { pending } = useFlowVerbs();
  const openReview = useOpenReview();
  const onReview = useCallback(
    (from: HTMLElement) => {
      openReview({ kind: "release", groupId }, { from });
    },
    [groupId, openReview],
  );
  const answer = work.answer?.release;
  const carriedKeys = answer?.carries;
  const carried = useMemo(
    () => (carriedKeys == null ? undefined : new Set(carriedKeys)),
    [carriedKeys],
  );
  const inFlight = answer?.inFlight ?? standing?.inFlight ?? undefined;
  return {
    offered: work.releaseAction === "release",
    reason: answer === undefined || answer.gate === "open" ? undefined : "Release is unavailable",
    releasing: inFlight !== undefined || pending.has(flowVerbKey({ kind: "release", groupId })),
    tag: answer?.tag ?? undefined,
    carries: answer?.carries?.length,
    carried,
    inFlight,
    standing,
    onReview,
  };
}

/**
 * The door to the next release's review where the projects page draws a project's next step:
 * the same review every other door opens (R1). `label` is the step's own words. The page draws it
 * only where navigation offers the release (`releaseOffers`), so it holds no application's Work:
 * the review it opens holds that.
 */
export function ZeropsReleaseVerb({
  groupId,
  label,
}: {
  readonly groupId: string;
  readonly label: string;
}) {
  const { pending } = useFlowVerbs();
  const openReview = useOpenReview();
  const releasing = pending.has(flowVerbKey({ kind: "release", groupId }));
  // A card's own solid button, as a change's *Review* is beside it: one look for what waits on you.
  return (
    <Button
      data-zerops-primary-action={REVIEW_RELEASE_LABEL}
      onClick={(event) => {
        openReview({ kind: "release", groupId }, { from: event.currentTarget });
      }}
    >
      {releasing ? flowVerbLabel("release", true) : label}
    </Button>
  );
}

/** What *Release* is offered on a page, or that it is not offered at all. */
export interface ReleaseOffer {
  /** False where the stage has nothing the production lacks, or there is no production. */
  readonly offered: boolean;
  /** A release is on its way: its review shows how far it got. */
  readonly releasing: boolean;
  /** The version it would cut, where the flow suggested one. */
  readonly tag: string | undefined;
  /**
   * How many pieces of merged work it puts live, as HQ's application work counts them
   * (`release.carries`): the one count of a release; `undefined` while HQ has not said.
   */
  readonly carries?: number | undefined;
  /** The work it carries, by work key (`changeWorkKey`); `undefined` while HQ has not said. */
  readonly carried?: ReadonlySet<string> | undefined;
  /** The release tag on its way to production (`release.inFlight`); `undefined` while none is. */
  readonly inFlight?: string | undefined;
  readonly standing?: ProductionStandingInput | undefined;
  /** Why it is not offered, as the flow's gate says; `undefined` while it is. */
  readonly reason: string | undefined;
  /** Opens the release's review from what was pressed: nothing is tagged from a page (R1). */
  readonly onReview: (from: HTMLElement) => void;
}
