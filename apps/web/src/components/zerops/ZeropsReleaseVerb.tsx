import { useInNearView } from "~/hooks/useInNearView";
import { useProjectRelease } from "~/zerops/projectDoor";
import { ReleaseAhead } from "~/zerops/useReleaseServicePlan";
import { useAppWork } from "~/zerops/useAppWork";
import { useCallback, useMemo } from "react";
import { flowVerbKey, flowVerbLabel } from "@t3tools/client-runtime/zerops";
import type { ReleaseCommits } from "@t3tools/client-runtime/zerops/carriedWords";
import type { ProductionStandingInput } from "@t3tools/client-runtime/zerops/work/placeLine";
import { useFlowVerbs } from "~/zerops/flowVerbs";
import { usePutLiveStanding } from "~/zerops/putLive";
import { REVIEW_RELEASE_LABEL, useOpenReview } from "~/zerops/review";
import { useReleaseStandingAsk } from "~/zerops/useReleaseAsk";
import { Button } from "../ui/button";
import { offerWhileInFlight, releaseInFlightOf } from "./releaseOffer.logic";

/**
 * The next release of a group as HQ's navigation offers it (`projectRelease`): one offered state
 * and one count for the menu, the pill and the Work panel. Which work it carries is Work's
 * (`release.carries`).
 */
export function useReleaseOffer(groupId: string, standing?: ProductionStandingInput): ReleaseOffer {
  const { pending } = useFlowVerbs();
  const openReview = useOpenReview();
  const release = useProjectRelease(groupId);
  const ask = useReleaseStandingAsk(release);
  const workRelease = useAppWork(groupId || null).answer?.release;
  const carriedKeys = workRelease?.carries;
  // A roll back on its way opens its own sheet, as the app bar's Release does.
  const rollsBackTo = standing?.rollsBackTo;
  const onReview = useCallback(
    (from: HTMLElement, tag?: string) => {
      openReview(
        tag === undefined && rollsBackTo !== undefined
          ? { kind: "rollback", groupId, tag: rollsBackTo }
          : { kind: "release", groupId, tag },
        { from },
      );
    },
    [groupId, openReview, rollsBackTo],
  );
  const carried = useMemo(
    () => (carriedKeys == null ? undefined : new Set(carriedKeys)),
    [carriedKeys],
  );
  // On its way as the Merged gate reads it (`mergedGateOf`): the offer's, else the Work answer's,
  // so no surface offers a second release, or says what one would take, while one runs.
  const inFlight = releaseInFlightOf(release.inFlight, standing?.inFlight, workRelease?.inFlight);
  // A first Put live that runs is its release on its way, as the app bar's Release says it.
  const puttingLive = usePutLiveStanding(groupId).kind === "going";
  return {
    ...offerWhileInFlight(release, inFlight, puttingLive),
    releasing:
      inFlight !== undefined ||
      puttingLive ||
      pending.has(flowVerbKey({ kind: "release", groupId })),
    failed: release.failed ?? undefined,
    tag: release.suggestion ?? undefined,
    carries: release.known ? release.count : undefined,
    commits: release.commits,
    carried,
    inFlight,
    standing,
    ask,
    onReview,
  };
}

/**
 * The door to the next release's review where the projects page draws a project's next step:
 * the same review every other door opens (R1). `label` is the step's own words. The page draws it
 * only where navigation offers the release (`releaseOffers`), and holds the review while the card is in view.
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
  const { ref, near } = useInNearView<HTMLButtonElement>();
  // A card's own solid button, as a change's *Review* is beside it: one look for what waits on you.
  return (
    <>
      {near ? <ReleaseAhead groupId={groupId} /> : null}
      <Button
        data-zerops-primary-action={REVIEW_RELEASE_LABEL}
        ref={ref}
        onClick={(event) => {
          openReview({ kind: "release", groupId }, { from: event.currentTarget });
        }}
      >
        {releasing ? flowVerbLabel("release", true) : label}
      </Button>
    </>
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
  /** What it puts live where that is no change (`projectRelease.commits`). */
  readonly commits?: ReleaseCommits | undefined;
  /** The work it carries, by work key (`changeWorkKey`); `undefined` while HQ has not said. */
  readonly carried?: ReadonlySet<string> | undefined;
  /** The release tag on its way to production (`release.inFlight`); `undefined` while none is. */
  readonly inFlight?: string | undefined;
  readonly standing?: ProductionStandingInput | undefined;
  /** Why it is not offered, in HQ's gate's words (`projectRelease.says`); `undefined` while it is. */
  readonly reason: string | undefined;
  /** It waits for Production's deploy key alone, which Production's own page mends. */
  readonly keyless?: true | undefined;
  /** What HQ's open gate says beside the release (`projectRelease.says`); `undefined` where none. */
  readonly note?: string | undefined;
  /** Where a reader who can't release stands with asking for it (`releaseAskOf`): its card asks. */
  readonly ask?: "asked" | "may" | undefined;
  /**
   * Opens the release's review from what was pressed: nothing is tagged from a page (R1). With no
   * `tag`, the review of what goes out now; with one, that release's own sheet.
   */
  readonly onReview: (from: HTMLElement, tag?: string) => void;
}
