/**
 * What goes to a place next, as its page's first card: one tinted card — its title and what it
 * holds under it, the one verb at its end. Production's is its next release (`nextReleaseView`:
 * ready, on its way, didn't go live): how many changes and who made them, and where it can be
 * opened, never a list of their titles (the release's sheet lists them); a stage's, the changes
 * that wait to be approved for it, each with its own *Review*, under a hairline.
 */
import { LINK_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { REVIEW_RELEASE_LABEL } from "~/zerops/review";
import type { CardReady } from "../projects/projectCard.logic";
import { nextReleaseView } from "../system";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";
import { Text } from "~/components/ui/text";
import type { ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";
import { ReleaseCount } from "./ReleaseSummary";

const NO_FACTS: ReadonlyArray<string | undefined> = [];

/**
 * Production's next release as a card; nothing where nothing waits. Named by the version its slide
 * makes (`LINK_WORDS.release`): how many changes and who made them, where it can be opened
 * (`seat`: Stage's tiles, or the missing Stage), and its one press, *Review release*. A release on
 * its way says so with its progress; one that did not go live, its pill.
 */
export function PlaceNextRelease({
  release,
  ready,
  count,
  faces,
  creates,
  seat,
}: {
  readonly release: ReleaseOffer;
  readonly ready: CardReady | undefined;
  /** How many changes it carries; none where HQ does not count them. */
  readonly count: number | undefined;
  /** The Mates who made them (`FaceStack`). */
  readonly faces: ReadonlyArray<ZeropsReviewMate>;
  /** What it does before it deploys: "creates db in production first" (`createsFirstLine`). */
  readonly creates?: string | undefined;
  /** Where it can be opened: `StageSeat`. */
  readonly seat: ReactNode;
}) {
  const summary = <ReleaseCount count={count} faces={faces} />;
  // Waiting, and not this person's to release: what waits, and why it is not offered.
  if (!release.offered && !release.releasing)
    return (
      <PlaceNextCard
        facts={[release.reason, creates]}
        seat={seat}
        state="waiting"
        summary={summary}
        title={LINK_WORDS.release(release.tag)}
      />
    );
  const view = nextReleaseView({ release, ready });
  if (view.kind === "none") return null;
  const releasing = view.kind === "releasing";
  return (
    <PlaceNextCard
      facts={view.kind === "failed" ? [...view.facts, creates] : releasing ? [] : [creates]}
      lead={view.kind === "failed" ? <Badge tone="danger">{view.pill}</Badge> : undefined}
      seat={releasing ? undefined : seat}
      state={view.kind}
      summary={releasing ? undefined : summary}
      title={releasing ? view.title : LINK_WORDS.release(release.tag)}
      verb={
        <Button
          data-zerops-primary-action={REVIEW_RELEASE_LABEL}
          onClick={(event) => {
            release.onReview(event.currentTarget, view.kind === "failed" ? view.tag : undefined);
          }}
          size="md"
          variant={view.kind === "ready" ? "primary" : "secondary"}
        >
          {view.verb}
        </Button>
      }
    />
  );
}

/**
 * The card itself. Props: `title`; `summary` (under it: how many changes and who made them);
 * `facts` (one muted line under that; empty parts left out); `seat` (where it can be opened);
 * `lead` (a pill before the title); `verb` (one `Button`); `state` (a data attribute naming the
 * state, for tests and harnesses); `children` (a Stage's changes to approve: `ChangeRow`s in a
 * `ChangeList`, under a hairline).
 */
export function PlaceNextCard({
  title,
  summary,
  facts = NO_FACTS,
  seat,
  lead,
  verb,
  state,
  children,
}: {
  readonly title: string;
  readonly summary?: ReactNode;
  readonly facts?: ReadonlyArray<string | undefined>;
  readonly seat?: ReactNode;
  readonly lead?: ReactNode;
  readonly verb?: ReactNode;
  readonly state: string;
  readonly children?: ReactNode;
}) {
  const line = facts.filter((fact) => fact !== undefined && fact !== "").join(" · ");
  return (
    // The one next step on the place: the kit's wash card, in the primary's tint.
    <Card className="min-w-0 overflow-hidden" data-zerops-next-block="" variant="wash">
      <div
        className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4"
        data-zerops-next-release={state}
      >
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex min-w-0 items-center gap-2.5">
              {lead}
              <Text className="min-w-0" variant="headline">
                {title}
              </Text>
            </div>
            {summary === undefined ? null : <span className="flex text-body">{summary}</span>}
            {line === "" ? null : <Text variant="description">{line}</Text>}
          </div>
          {seat}
        </div>
        {verb === undefined || verb === null ? null : <span className="flex shrink-0">{verb}</span>}
      </div>
      {children === undefined || children === null ? null : (
        <div className="border-t border-primary/15 px-5 pt-3 pb-2">{children}</div>
      )}
    </Card>
  );
}
