/**
 * What goes to a place next, as the first row of its list: Production's next release
 * (`nextReleaseView`: ready, on its way, didn't go live), by its version, how many changes and who
 * made them, never their titles (the release's sheet lists them), with its one press; a Stage's
 * changes that wait for the reader, by how many and who made them, unfolding to each one.
 */
import { LINK_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { RocketIcon, SquareKanbanIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { LogoTile } from "~/components/ui/logo-tile";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { REVIEW_RELEASE_LABEL } from "~/zerops/review";
import type { ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";
import { FailedWords, RunMark } from "~/components/settingsNext/places/PlaceRuns";
import { PageRow, RowUnfolds } from "~/components/settingsNext/pageRows";

import type { CardReady } from "../projects/projectCard.logic";
import { nextReleaseView } from "../system";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";
import { FaceStack } from "./ReleaseSummary";
import { changesWords } from "./releaseSummary.logic";

const said = (parts: ReadonlyArray<string | undefined>) =>
  parts.filter((part) => part !== undefined && part !== "").join(" · ") || undefined;

/**
 * Production's next release as its list's first row; nothing where nothing waits. Named by the
 * version its slide makes: how many changes and who made them, and its one press, *Review
 * release*. One on its way says so, its press its progress; one that did not go live says it in
 * red, its press why. Waiting and not this person's to release, why it is not offered, no press.
 */
export function PlaceNextRelease({
  release,
  ready,
  count,
  faces,
  creates,
  later,
}: {
  readonly release: ReleaseOffer;
  readonly ready: CardReady | undefined;
  /** How many changes it carries; none where HQ does not count them. */
  readonly count: number | undefined;
  /** The Mates who made them (`FaceStack`). */
  readonly faces: ReadonlyArray<ZeropsReviewMate>;
  /** What it does before it deploys: "creates db in production first" (`createsFirstLine`). */
  readonly creates?: string | undefined;
  /** While one is on its way, what merged after it waits for the next (`laterChangesLine`). */
  readonly later?: string | undefined;
}) {
  const phone = useIsMobile();
  const title = release.tag ?? LINK_WORDS.release(undefined);
  // On a phone who made them stands under the title, which takes the row's width.
  const faced = (words: string | undefined) =>
    phone && faces.length > 0 ? (
      <span className="flex min-w-0 flex-wrap items-center gap-x-2">
        <FaceStack faces={faces} />
        {words === undefined ? null : <span>{words}</span>}
      </span>
    ) : (
      words
    );
  const counted = count === undefined ? undefined : changesWords(count);
  const rocket = (
    <LogoTile>
      <RocketIcon />
    </LogoTile>
  );
  if (!release.offered && !release.releasing)
    return (
      <PageRow
        end={phone ? undefined : <FaceStack faces={faces} />}
        lead={rocket}
        line={faced(said([counted, release.reason, creates]))}
        title={title}
      />
    );
  const view = nextReleaseView({ release, ready });
  if (view.kind === "none") return null;
  const press = (
    <Button
      data-zerops-primary-action={REVIEW_RELEASE_LABEL}
      onClick={(event) => {
        release.onReview(event.currentTarget, view.kind === "failed" ? view.tag : undefined);
      }}
      size="sm"
      variant={view.kind === "releasing" ? "secondary" : "primary"}
    >
      {view.verb}
    </Button>
  );
  if (view.kind === "releasing")
    return <PageRow end={press} lead={rocket} line={later} title={view.title} />;
  if (view.kind === "failed")
    return (
      <PageRow
        fix={press}
        lead={<RunMark tone="danger" />}
        line={
          <>
            <FailedWords>{view.pill}</FailedWords>
            {said([...view.facts, creates]) === undefined
              ? null
              : ` · ${said([...view.facts, creates])}`}
          </>
        }
        title={title}
      />
    );
  return (
    <PageRow
      end={
        phone ? undefined : (
          <>
            <FaceStack faces={faces} />
            {press}
          </>
        )
      }
      fix={phone ? press : undefined}
      lead={rocket}
      line={faced(said([counted, creates]))}
      title={title}
    />
  );
}

/**
 * The changes that wait for the reader before they reach a Stage: how many and who made them, its
 * press opening the first; the row unfolds to each one, each opening its own review.
 */
export function PlaceChangesWait({
  title,
  faces,
  onReview,
  children,
}: {
  /** "6 changes wait for you" (`stageNextTitle`). */
  readonly title: string;
  readonly faces: ReadonlyArray<ZeropsReviewMate>;
  /** Opens the first one's review, from the press. */
  readonly onReview: (from: HTMLElement) => void;
  /** Each change's own row. */
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const phone = useIsMobile();
  const review = (
    <Button
      onClick={(event) => {
        onReview(event.currentTarget);
      }}
      size="sm"
    >
      Review
    </Button>
  );
  return (
    <>
      <PageRow
        end={
          <>
            {phone ? null : <FaceStack faces={faces} />}
            {phone ? null : review}
            <span className={open ? "rotate-180" : undefined}>
              <RowUnfolds />
            </span>
          </>
        }
        fix={phone ? review : undefined}
        line={phone && faces.length > 0 ? <FaceStack faces={faces} /> : undefined}
        lead={
          <LogoTile>
            <SquareKanbanIcon />
          </LogoTile>
        }
        onPress={() => setOpen(!open)}
        title={title}
      />
      {open ? children : null}
    </>
  );
}
