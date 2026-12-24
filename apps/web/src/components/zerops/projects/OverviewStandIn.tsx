/**
 * The overview while it is read: its own shape — the title row, the filters' row and the project
 * cards side by side — at the places the page draws them, painted once and replaced by the page
 * in one frame. It says no words but its title, which is the page's own and never taken back.
 * The reload's whole path stands in with it (the router, the chat's layout, the door, HQ's member
 * read), so a reload paints this once and then the cards in the same places.
 */
import { useState } from "react";

import { cn } from "~/lib/utils";
import { overviewDrewCards, rememberedOverviewCards } from "~/zerops/overviewCardCount";

import { Loading } from "../../ui/loading";
import { PageHeader } from "../../ui/page-header";
import { Skeleton } from "../../ui/skeleton";
import { ZeropsHostedFrame } from "../landing/ZeropsHostedFrame";
import { InPhoneBar, useInPhoneBar } from "../system/PhoneBar";
import { Card } from "~/components/ui/card";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { PROJECTS_PAGE_NAME } from "./projectsView.logic";
import { CARD_ROOM, CARD_ROW, FILTERS, RAIL, ROW_CARD } from "./overviewLayout";

/** The cards this browser's overview drew last, with their projects and heights where it knew them. */
const rememberedCards = () => rememberedOverviewCards();

/** The title row, as `ZeropsProjectsHeader` stands it: the filters' seats beside it on a desktop. */
function TitleRow() {
  const inBar = useInPhoneBar();
  return (
    <InPhoneBar>
      <PageHeader
        className={inBar ? "min-w-0 flex-1" : "-mt-2"}
        data-overview-stand-in-title=""
        summary={inBar ? undefined : <OverviewFiltersStandIn />}
        title={PROJECTS_PAGE_NAME}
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
  height,
}: {
  readonly label?: string | undefined;
  readonly id?: string | undefined;
  readonly ref?: ((element: HTMLElement | null) => void) | undefined;
  readonly unread?: boolean;
  /** How tall the card stood last (`rememberedOverviewCards`): the stand-in's own height. */
  readonly height?: number | undefined;
}) {
  // Its own card's last height where it has an id and none is given.
  const [remembered] = useState(() =>
    height !== undefined || id === undefined
      ? undefined
      : rememberedCards().find((card) => card.id === id)?.height,
  );
  const tall = height ?? remembered;
  return (
    <div
      aria-busy={label === undefined || unread ? undefined : "true"}
      aria-label={label}
      className={ROW_CARD}
      id={id}
      ref={ref}
      role={label === undefined ? undefined : "listitem"}
      style={tall === undefined ? undefined : { height: tall }}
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
 * as many as this browser's overview drew last, each as tall as it stood then.
 */
export function OverviewCardsStandIn({ count }: { readonly count?: number }) {
  // As many as this browser's overview drew last (`rememberedOverviewCards`), read once.
  // Each as tall as it drew last, in their order.
  const [remembered] = useState(rememberedCards);
  const cards = count ?? remembered.length;
  return (
    <Loading label="Your projects">
      <div className={RAIL}>
        <div className={CARD_ROW} data-overview-stand-in-cards="">
          {Array.from({ length: cards }, (_, index) => (
            <ProjectCardStandIn height={remembered[index]?.height} key={index} />
          ))}
        </div>
      </div>
    </Loading>
  );
}

/** The filters a page draws before it knows which it offers: every one, uncounted. */
const EVERY_FILTER: ReadonlyArray<OverviewFilterSeat> = [
  { label: "All" },
  { label: NEEDS_YOU_WORD },
  { label: "Mine" },
  { label: "Working" },
];

interface OverviewFilterSeat {
  readonly label: string;
  readonly count?: number | undefined;
}

/**
 * The filters' seats: where the page's filters stand once its cards do (`OverviewFilters`), each
 * as wide as its tab's words, so a narrow column wraps them where it wraps the tabs.
 */
export function OverviewFiltersStandIn({
  filters = EVERY_FILTER,
}: {
  readonly filters?: ReadonlyArray<OverviewFilterSeat> | undefined;
}) {
  return (
    // The tabs' own row and seats (`TabRow`, `Tab`): their boxes, without their ground.
    <div aria-hidden="true" className={cn(FILTERS, "flex w-fit items-center gap-0.75 p-0.75")}>
      {filters.map((filter) => (
        <span
          className="relative flex h-7 items-center gap-1.5 px-2 font-medium text-body pointer-coarse:h-8"
          key={filter.label}
        >
          <span className="invisible">{filter.label}</span>
          {filter.count === undefined ? null : (
            <span className="invisible tabular-nums">{filter.count}</span>
          )}
          <span className="absolute inset-x-2 top-1/2 -translate-y-1/2">
            <Skeleton className="h-3 w-full" shape="pill" />
          </span>
        </span>
      ))}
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
