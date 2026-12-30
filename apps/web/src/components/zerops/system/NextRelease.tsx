/**
 * What goes to production next, on its place's row (`nextReleaseView`): one tinted line, its title,
 * its facts muted, the one verb at its end. Nothing waiting draws nothing, so a caller needs no
 * guard of its own.
 */
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { REVIEW_RELEASE_LABEL } from "~/zerops/review";
import type { CardReady } from "../projects/projectCard.logic";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";
import { nextReleaseView } from "./NextRelease.logic";

/** What `NextRelease` reads: the shapes `useApplicationPlaces(groupId).next` hands over. */
export interface NextReleaseInput {
  /** `useReleaseOffer(groupId)`: offered, on its way, its tag, and `onReview(from)`. */
  readonly release: ReleaseOffer;
  /** `cardReady(flow)`: how many changes and commits, where tested, what production runs. */
  readonly ready: CardReady | undefined;
  /** The stage runs every change it carries; `undefined` while unread or without a stage. */
  readonly onStage?: boolean | undefined;
}

/** Its verb opens the release review: ready, on its way (its progress), didn't go live (why). */
export function NextRelease({
  release,
  ready,
  onStage,
  failureSaid = false,
}: NextReleaseInput & {
  /**
   * The place line over it already says the release failed and what still runs: the bar then
   * keeps to what waits and the way in, one failure said once.
   */
  readonly failureSaid?: boolean;
}) {
  const view = nextReleaseView({ release, ready, onStage });
  if (view.kind === "none") return null;
  const said = failureSaid && view.kind === "failed";
  const facts = view.kind === "releasing" || said ? [] : view.facts;
  return (
    // The one next step: the kit's wash card, in the primary's tint.
    <Card data-zerops-next-release={view.kind} variant="wash">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 px-3 py-2 text-body">
        {view.kind === "failed" && !said ? <Badge tone="danger">{view.pill}</Badge> : null}
        <span className="min-w-0 font-medium text-foreground">{view.title}</span>
        {facts.map((fact) => (
          <span className="min-w-0 text-muted-foreground" key={fact}>
            {fact}
          </span>
        ))}
        <span className="ms-auto flex shrink-0">
          <Button
            data-zerops-primary-action={REVIEW_RELEASE_LABEL}
            onClick={(event) => {
              // See why opens the failed release's own sheet, whose press reviews what waits now.
              release.onReview(event.currentTarget, view.kind === "failed" ? view.tag : undefined);
            }}
            size="sm"
            variant={view.kind === "ready" ? "primary" : "secondary"}
          >
            {view.verb}
          </Button>
        </span>
      </div>
    </Card>
  );
}
