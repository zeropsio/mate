import { useProjectOffers, useProjectRelease } from "~/zerops/projectDoor";
import { useOpenPutLive } from "~/zerops/placeSheet";
import { useAppWork } from "~/zerops/useAppWork";
import { useCallback, useMemo, useState } from "react";
import { flowVerbKey, flowVerbLabel } from "@t3tools/client-runtime/zerops";
import type { ProductionStandingInput } from "@t3tools/client-runtime/zerops/work/placeLine";
import { useFlowVerbs } from "~/zerops/flowVerbs";
import { REVIEW_RELEASE_LABEL, useOpenReview } from "~/zerops/review";
import { Button } from "../ui/button";
import type { MergedGateAsk } from "./board/MergedGate";

/**
 * The next release of a group as HQ's navigation offers it (`projectRelease`): one offered state
 * and one count for the menu, the pill and the Work panel. Which work it carries is Work's
 * (`release.carries`).
 */
export function useReleaseOffer(groupId: string, standing?: ProductionStandingInput): ReleaseOffer {
  const { pending, askRelease } = useFlowVerbs();
  const openReview = useOpenReview();
  const release = useProjectRelease(groupId);
  // The reader's ask to release: on its way while HQ takes it, or refused in HQ's words.
  const [askRefused, setAskRefused] = useState<string | null>(null);
  const onAsk = useCallback(() => {
    setAskRefused(null);
    void askRelease(groupId).then((outcome) => {
      if (!outcome.ok) setAskRefused(outcome.reason);
    });
  }, [askRelease, groupId]);
  const ask: MergedGateAsk = pending.has(flowVerbKey({ kind: "ask-release", groupId }))
    ? { s: "asking" }
    : askRefused === null
      ? { s: "idle" }
      : { s: "refused", words: askRefused };
  // HQ lets the reader set up the Production it lacks: what is merged has nowhere to go yet.
  const { putLive } = useProjectOffers(groupId);
  const openPutLive = useOpenPutLive();
  const carriedKeys = useAppWork(groupId || null).answer?.release.carries;
  const onReview = useCallback(
    (from: HTMLElement) => {
      openReview({ kind: "release", groupId }, { from });
    },
    [groupId, openReview],
  );
  const carried = useMemo(
    () => (carriedKeys == null ? undefined : new Set(carriedKeys)),
    [carriedKeys],
  );
  const inFlight = release.inFlight ?? standing?.inFlight ?? undefined;
  return {
    offered: release.offered,
    // With no Production, Put it live says what HQ's closed gate would.
    reason: release.refused && !putLive ? (release.says ?? undefined) : undefined,
    releasing: inFlight !== undefined || pending.has(flowVerbKey({ kind: "release", groupId })),
    failed: release.failed ?? undefined,
    tag: release.suggestion ?? undefined,
    carries: release.known ? release.count : undefined,
    carried,
    inFlight,
    standing,
    onReview,
    ask,
    onAsk,
    ...(putLive ? { onPutLive: () => openPutLive(groupId) } : {}),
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
  /**
   * The tag of Production's last release where it ended without landing (`projectRelease.failed`),
   * for every reader; `undefined` where it landed.
   */
  readonly failed: string | undefined;
  /** The version it would cut, where the flow suggested one. */
  readonly tag: string | undefined;
  /**
   * How many changes it puts live, as HQ's release offer counts them (`projectRelease`): the one
   * count of a release; `undefined` while HQ has not said.
   */
  readonly carries?: number | undefined;
  /** The work it carries, by work key (`changeWorkKey`); `undefined` while HQ has not said. */
  readonly carried?: ReadonlySet<string> | undefined;
  /** The release tag on its way to production (`release.inFlight`); `undefined` while none is. */
  readonly inFlight?: string | undefined;
  readonly standing?: ProductionStandingInput | undefined;
  /** Why it is not offered, in HQ's gate's words (`projectRelease.says`); `undefined` while it is. */
  readonly reason: string | undefined;
  /** Opens the release's review from what was pressed: nothing is tagged from a page (R1). */
  readonly onReview: (from: HTMLElement) => void;
  /** No Production yet, and HQ lets the reader set it up: opens *Put it live*. */
  readonly onPutLive?: (() => void) | undefined;
  /** Where the reader's ask to release stands (`ask-release`); absent where no page asks. */
  readonly ask?: MergedGateAsk | undefined;
  /** Asks the releasers to release the candidate HQ's offer proposes now. */
  readonly onAsk?: (() => void) | undefined;
}
