/**
 * A place — production or a stage — on one line, the one drawing of a place on every page and
 * panel (`placeLineView`): dot · name · a pill where not calm · what runs · address ↗.
 *
 * - `compact` (overview card, Mate panels): its name opens the place's page.
 * - `row` (the project page): the whole line opens the place's page — it fills under the pointer
 *   as a list's row does — a chevron at its end.
 * - `header` (the place's own page, beside its title): the title is already drawn by the page.
 */
import type { ReleaseFailure } from "@t3tools/client-runtime/zerops/releaseFacts";
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { InlineButton } from "~/components/ui/button";
import { formatElapsed } from "~/components/ui/progress.logic";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import type { PlaceLine as PlaceLineData } from "../projects/projectCard.logic";
import { placeLineView, settingsPlaceWords } from "./PlaceLine.logic";

type PlaceLineDensity = "compact" | "row" | "header";

/**
 * Props: `line` (one of `placeLines(…)` / `useApplicationPlaces(groupId).places`); `groupId` (its
 * project: with it, and the line's `projectId`, its name opens `/group/$groupId/$projectId`);
 * `density` (default `compact`); `trailing` (`row` only: something at the line's end before its
 * chevron — *Add stage* on a missing stage, a place's Sites and Vault (`PlaceDoors`) — which then
 * stands outside the line's press); `sites` (its Sites door stands at its end, the caller's: the
 * line then prints no address, which is the door's to open — an address is said once).
 * A Settings row says the place's standing as prose and can open its inline detail by environment ID.
 */
export function PlaceLine({
  line,
  groupId,
  density = "compact",
  trailing,
  sites = false,
  settings,
}: {
  readonly line: PlaceLineData;
  readonly groupId?: string | undefined;
  readonly density?: PlaceLineDensity;
  readonly trailing?: ReactNode;
  readonly sites?: boolean;
  readonly settings?: {
    readonly attention?: boolean | undefined;
    readonly environmentId?: string | undefined;
    readonly kind?: "git" | "outside" | undefined;
    readonly releaseFailure?: ReleaseFailure | undefined;
  };
}) {
  const view = placeLineView(line);
  const { facts } = view;
  // A compact line that is not calm gives its address's room to why: "Down · app and db failed"
  // reads whole, where the address would cut both. The place's page still carries it.
  const address =
    sites || (density === "compact" && view.pill !== undefined) ? undefined : view.address;
  const environmentId = settings?.environmentId;
  const door =
    groupId === undefined
      ? undefined
      : environmentId !== undefined
        ? {
            params: { groupId },
            search: { setup: "places" as const, place: environmentId },
            to: "/group/$groupId/flow" as const,
          }
        : line.projectId === undefined
          ? undefined
          : {
              params: { groupId, projectId: line.projectId },
              to: "/group/$groupId/$projectId" as const,
            };
  const header = density === "header";
  const [versionWord, ...versionFacts] = view.addressLine.slice(1);
  const nameClass = cn(
    "font-medium text-foreground",
    settings === undefined ? "shrink-0" : "min-w-0 wrap-anywhere",
  );
  const name = header ? null : door !== undefined ? (
    <Link
      {...door}
      className={cn(
        nameClass,
        "outline-none",
        density === "row"
          ? "after:absolute after:inset-0 after:rounded-control focus-visible:after:ring-2 focus-visible:after:ring-ring"
          : "rounded-mark underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring",
      )}
      data-zerops-place-name=""
      preload="intent"
    >
      {view.title}
    </Link>
  ) : (
    <span className={nameClass} data-zerops-place-name="">
      {view.title}
    </span>
  );
  const words = (
    <>
      {view.pill === undefined ? null : (
        <Badge data-zerops-place-pill="" tone={view.pill.tone}>
          {view.pill.word}
        </Badge>
      )}
      {header && versionWord === undefined && view.state !== undefined ? (
        <span className="shrink-0 text-foreground">{view.state}</span>
      ) : null}
      {versionWord === undefined ? null : (
        <>
          {header ? null : <Sep />}
          <Tooltip>
            <TooltipTrigger
              render={<span className="flex min-w-0 items-center gap-x-1 text-muted-foreground" />}
            >
              <span className="min-w-0 truncate">{versionWord}</span>
              {versionFacts.length === 0 ? null : (
                <span className="shrink-0">{` · ${versionFacts.join(" · ")}`}</span>
              )}
            </TooltipTrigger>
            <TooltipPopup>{[versionWord, ...versionFacts].join(" · ")}</TooltipPopup>
          </Tooltip>
        </>
      )}
      {facts.map((fact, index) => (
        <Fragment key={`${String(index)}:${fact}`}>
          {index === 0 && versionWord === undefined ? null : <Sep />}
          <span className="min-w-0 shrink-2 truncate text-muted-foreground">{fact}</span>
        </Fragment>
      ))}
      {line.clock === undefined ? null : <PlaceClock since={line.clock.since} />}
      {address === undefined ? null : (
        <>
          <Sep />
          <Tooltip>
            <TooltipTrigger
              render={
                <InlineButton
                  aria-label={`Open ${view.title} at ${address.host}`}
                  className={cn(
                    "relative z-10",
                    density === "compact" ? "@container min-w-4 grow basis-0" : "min-w-0 shrink",
                  )}
                  data-zerops-place-address=""
                  render={<a href={address.url} rel="noreferrer" target="_blank" />}
                  tone="muted"
                />
              }
            >
              <span className={cn("truncate", density === "compact" && "@max-[4rem]:hidden")}>
                {address.host}
              </span>
              <ArrowUpRightIcon aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup>{address.host}</TooltipPopup>
          </Tooltip>
        </>
      )}
    </>
  );
  const dot = (
    <Badge
      aria-label={view.pill?.word ?? view.state ?? facts[0] ?? view.title}
      dot
      tone={view.tone}
    />
  );
  if (density === "row")
    return (
      <div
        className={cn(
          // Its box is the measure of what stands at its end (`PlaceDoors`' words).
          "@container/place relative flex min-h-8 min-w-0 items-center gap-2 rounded-control text-body",
          // What opens answers the pointer as a list's row does; its address and its verbs are
          // their own presses and leave it still.
          door !== undefined &&
            "-mx-2 px-2 transition-colors duration-150 has-[[data-zerops-place-name]:hover]:bg-item-hover has-[[data-zerops-place-name]:focus-visible]:bg-item-hover motion-reduce:transition-none",
        )}
        data-zerops-place-line="row"
        data-zerops-place={line.kind}
      >
        {dot}
        {settings === undefined ? (
          <>
            {name}
            <span className="flex min-w-0 flex-1 items-center gap-x-2 whitespace-nowrap">
              {words}
            </span>
          </>
        ) : (
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 py-1">
            {name}
            <span className="min-w-0 wrap-anywhere text-muted-foreground">
              {settingsPlaceWords(line, view, settings.releaseFailure, settings.kind).join(" · ")}
            </span>
          </div>
        )}
        {settings?.attention === true ? (
          <Badge aria-label="Needs attention" dot role="img" tone="warning" />
        ) : null}
        {trailing === undefined || trailing === null ? null : (
          <span className="relative z-10 flex shrink-0 items-center">{trailing}</span>
        )}
        {door !== undefined ? (
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        ) : null}
      </div>
    );
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-y-0.5 text-body",
        // Beside a page's title the line may wrap; in a card's or a panel's column it stays one
        // line, its facts and address cut at the column's edge.
        header ? "flex-wrap gap-x-2" : "gap-x-1 whitespace-nowrap",
      )}
      data-zerops-place-line={density}
      data-zerops-place={line.kind}
    >
      {dot}
      {name}
      {words}
    </div>
  );
}

function Sep() {
  return (
    <span aria-hidden="true" className="shrink-0 text-muted-foreground/60">
      ·
    </span>
  );
}

/** How long a place's wait has run: it ticks here alone, never the page around it. */
function PlaceClock({ since }: { readonly since: number }) {
  const nowMs = useSecondsNowMs(true);
  return (
    <>
      <Sep />
      <span className="shrink-0 text-muted-foreground tabular-nums">
        {formatElapsed(nowMs - since)}
      </span>
    </>
  );
}
