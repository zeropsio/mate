/**
 * The overview while it is read: its own shape — the title row, the filters' row and the project
 * cards side by side — at the places the page draws them, painted once and replaced by the page
 * in one frame. It says no words but its title, which is the page's own and never taken back.
 * The reload's whole path stands in with it (the router, the chat's layout, the door, HQ's member
 * read), so a reload paints this once and then the cards in the same places.
 */
import { useState } from "react";

import { cn } from "~/lib/utils";
import {
  overviewDrewCards,
  rememberedOverviewAsks,
  rememberedOverviewCards,
} from "~/zerops/overviewCardCount";

import { Loading } from "../../ui/loading";
import { PageHeader } from "../../ui/page-header";
import { Skeleton } from "../../ui/skeleton";
import { ZeropsHostedFrame } from "../landing/ZeropsHostedFrame";
import { InPhoneBar, useInPhoneBar } from "../system/PhoneBar";
import { Card } from "~/components/ui/card";
import {
  CARD_ROOM,
  CARD_ROW,
  FILTERS,
  NEEDS_CARD_W,
  PROJECT_CARD_W,
  RAIL,
  ROW_CARD,
} from "./overviewLayout";

/** The title row, as `ZeropsProjectsHeader` stands it: the filters' seats beside it on a desktop. */
function TitleRow() {
  const inBar = useInPhoneBar();
  return (
    <InPhoneBar>
      <PageHeader
        className={inBar ? "min-w-0 flex-1" : "-mt-2"}
        data-overview-stand-in-title=""
        summary={inBar ? undefined : <OverviewFiltersStandIn />}
        title="Overview"
      />
    </InPhoneBar>
  );
}

/**
 * One project card's box, its words grey. A card waiting for its detail stands in with it under the card's own name (`label`, `ref`, `id`).
 * `unread`: the card is out of sight and nothing reads its detail until it comes near (`useBoardWhileSeen`):
 * it holds its place as an empty box, neither busy nor grey, since nothing is on its way to it.
 */
export function ProjectCardStandIn({
  label,
  id,
  ref,
  unread = false,
  width = PROJECT_CARD_W,
}: {
  /** Its card's width: a project's, or Needs you's. */
  readonly width?: string;
  readonly label?: string | undefined;
  readonly id?: string | undefined;
  readonly ref?: ((element: HTMLElement | null) => void) | undefined;
  readonly unread?: boolean;
}) {
  return (
    <div
      aria-busy={label === undefined || unread ? undefined : "true"}
      aria-label={label}
      className={cn(ROW_CARD, width)}
      id={id}
      ref={ref}
      role={label === undefined ? undefined : "listitem"}
    >
      <Card className="min-h-0 w-full" variant="sheet">
        {unread ? null : <StandInWords />}
      </Card>
    </div>
  );
}

/** A card's words, grey. */
function StandInWords() {
  return (
    <div className={cn(CARD_ROOM, "gap-3")}>
      <div className="flex items-center gap-2.5 px-1">
        <Skeleton className="size-8 shrink-0" shape="pill" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Skeleton className="h-3.5 w-2/5" />
          <Skeleton className="h-3 w-3/5" />
        </div>
      </div>
      <div className="flex flex-col gap-2.5 px-1 pt-2 pb-2">
        <Skeleton className="h-3 w-4/5" />
        <Skeleton className="h-3 w-3/5" />
        <Skeleton className="h-3 w-2/3" />
      </div>
    </div>
  );
}

/**
 * The cards' rail, as `ProjectCards` lays it out: the same row and card boxes, their words grey —
 * as many as this browser's overview drew last.
 */
export function OverviewCardsStandIn({ count }: { readonly count?: number }) {
  // As many as this browser's overview drew last (`rememberedOverviewCards`), read once; Needs
  // you's first where it drew one (`rememberedOverviewAsks`), at its own width.
  const [remembered] = useState(rememberedOverviewCards);
  const [asks] = useState(rememberedOverviewAsks);
  const cards = count ?? remembered;
  return (
    <Loading label="Your projects">
      <div className={RAIL}>
        <div className={CARD_ROW} data-overview-stand-in-cards="">
          {asks ? <ProjectCardStandIn width={NEEDS_CARD_W} /> : null}
          {Array.from({ length: cards }, (_, index) => (
            <ProjectCardStandIn key={index} />
          ))}
        </div>
      </div>
    </Loading>
  );
}

/** The filters' seats: where the page's filters stand once its cards do (`OverviewFilters`). */
export function OverviewFiltersStandIn() {
  return (
    <div aria-hidden="true" className={cn(FILTERS, "h-7 gap-5 px-2.5")}>
      <Skeleton className="h-3 w-4.5" shape="pill" />
      <Skeleton className="h-3 w-22" shape="pill" />
      <Skeleton className="h-3 w-12.5" shape="pill" />
    </div>
  );
}

/**
 * The page's body under its frame: what `ZeropsProjectsPage` draws until it paints. Only where
 * this browser drew project cards before: an account seen for the first time, or one with no
 * project, may open on its first run, which has neither this title nor a card to take back.
 */
export function OverviewStandInBody() {
  const [drewCards] = useState(overviewDrewCards);
  const inBar = useInPhoneBar();
  if (!drewCards) return null;
  return (
    <>
      <TitleRow />
      <div className="space-y-6 pb-12">
        {inBar ? <OverviewFiltersStandIn /> : null}
        <div className="flex flex-col gap-4">
          <OverviewCardsStandIn />
        </div>
      </div>
    </>
  );
}

/** The whole page, its frame included: for a wait that stands before the page mounts. */
export function OverviewStandIn() {
  return (
    <ZeropsHostedFrame bar={false} width="full">
      <OverviewStandInBody />
    </ZeropsHostedFrame>
  );
}
