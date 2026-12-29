/**
 * A place — production or a stage — on one line, the one drawing of a place on every page and
 * panel (`placeLineView`): dot · name · a pill where not calm · what runs, and its address ↗ in the
 * slot at the line's end.
 *
 * - `compact` (overview card, Mate panels): its name opens the place's page.
 * - `row` (the project page): the whole line opens the place's page — it fills under the pointer
 *   as a list's row does — a chevron at its end.
 * - `header` (the place's own page, beside its title): the title is already drawn by the page.
 */
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { InlineButton } from "~/components/ui/button";
import { formatElapsed } from "~/components/ui/progress.logic";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import type { PlaceLine as PlaceLineData } from "../projects/projectCard.logic";
import { placeLineView } from "./PlaceLine.logic";
import { RunMeter } from "./RunMeter";
import { placePageLocation } from "~/components/settingsNext/settingsNext.logic";

type PlaceLineDensity = "compact" | "row" | "header";

/**
 * Props: `line` (one of `placeLines(…)` / `useApplicationPlaces(groupId).places`); `groupId` (its
 * project: with it, and the line's `projectId`, its name opens `/group/$groupId/$projectId`);
 * `density` (default `compact`); `tiles` (`row`: a fix where it is not well, or a release's
 * progress, taking the line under its words on a phone; the line then prints no address); `sites`
 * (`row`: what opens there, on a line of its own under the words); `sited`
 * (its doors' **Sites** opens its addresses, so the line prints none: an address is said once);
 * `trailing` (`row` only:
 * something at the line's end before its chevron — its doors (`PlaceDoors`) — which then stands
 * outside the line's press);
 * `says` (`row` only: what a calm place holds, in the project page's words — Live and its version
 * on Production, the next release on Stage — in place of its version and facts).
 */
export function PlaceLine({
  line,
  groupId,
  density = "compact",
  tiles,
  sites,
  sited = false,
  trailing,
  says,
}: {
  readonly line: PlaceLineData;
  readonly groupId?: string | undefined;
  readonly density?: PlaceLineDensity;
  readonly tiles?: ReactNode;
  readonly sites?: ReactNode;
  readonly sited?: boolean;
  readonly trailing?: ReactNode;
  readonly says?: ReactNode;
}) {
  const view = placeLineView(line);
  const { facts } = view;
  // A compact line that is not calm gives its address's room to why: "Down · app and db failed"
  // reads whole, where the address would cut both. The place's page still carries it.
  const drawsTiles = tiles !== undefined && tiles !== null;
  const address =
    drawsTiles || sited || (density === "compact" && view.pill !== undefined)
      ? undefined
      : view.address;
  // The address press says where it leads, its host cut or folded away as it may be.
  const opensAt = (host: string) => `Open ${view.title} at ${host}`;
  const projectId = line.projectId;
  const opens = groupId !== undefined && projectId !== undefined;
  const header = density === "header";
  // A card's line under way says what goes on and how far, as a first release's row does: what
  // runs meanwhile and who started it are its page's to say.
  const runOnly = density === "compact" && line.run !== undefined;
  const [versionWord, ...releaseFacts] = runOnly ? [] : view.addressLine.slice(1);
  // A card's production says its version alone, its slot holding the address: when it went live
  // is the version's tooltip.
  const versionFacts = density === "compact" && line.kind === "production" ? [] : releaseFacts;
  const name = header ? null : opens ? (
    <Link
      className={cn(
        "shrink-0 font-medium text-foreground outline-none",
        density === "row"
          ? "after:absolute after:inset-0 after:rounded-control focus-visible:after:ring-2 focus-visible:after:ring-ring"
          : "rounded-mark underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring",
      )}
      data-zerops-place-name=""
      {...placePageLocation(groupId, projectId)}
      preload="intent"
    >
      {view.title}
    </Link>
  ) : (
    <span className="shrink-0 font-medium text-foreground" data-zerops-place-name="">
      {view.title}
    </span>
  );
  const words =
    says !== undefined && view.pill === undefined ? (
      // Its presses (Live's, the next release's door) stand over the line's own press, as its
      // address does.
      <span
        className="flex min-w-0 items-center gap-x-1.5 *:data-[slot=inline-button]:relative *:data-[slot=inline-button]:z-10"
        data-zerops-place-says=""
      >
        {says}
      </span>
    ) : (
      <>
        {view.pill === undefined ? null : (
          <Badge
            // The value a place misses gives way before the word that it misses one.
            className={view.pill.tone === "warning" ? "shrink-0" : "shrink"}
            data-zerops-place-pill=""
            tone={view.pill.tone}
          >
            {view.pill.folds === undefined ? (
              <span className="truncate">{view.pill.word}</span>
            ) : (
              <span className="truncate">
                {view.pill.word.slice(0, -view.pill.folds.length)}
                <span
                  className={cn(
                    "whitespace-pre",
                    density === "compact" && "@max-[21rem]/line:hidden",
                    // A card's line at rest is measured by its box, as its doors are.
                    density === "compact" && line.run === undefined && "@max-md/place:hidden",
                    density === "row" && "@max-md/place:hidden",
                  )}
                >
                  {view.pill.folds}
                </span>
              </span>
            )}
          </Badge>
        )}
        {header && versionWord === undefined && view.state !== undefined ? (
          <span className="shrink-0 text-foreground">{view.state}</span>
        ) : null}
        {versionWord === undefined ? null : (
          // A narrow row says its pill whole ("v0.1.3 didn't go live") before what runs meanwhile.
          <span
            className={cn("contents", !header && view.pill !== undefined && "@max-md/place:hidden")}
          >
            {header ? null : <Sep />}
            <Tooltip>
              <TooltipTrigger
                render={
                  <span className="flex min-w-0 items-center gap-x-1 text-muted-foreground" />
                }
              >
                {/* Narrow, both are cut and neither runs under the line's end: the version keeps
                  its first characters, a short one ("main") whole, then the facts give way. */}
                <span className={cn("truncate", versionWord.length > 7 ? "min-w-12" : "shrink-0")}>
                  {versionWord}
                </span>
                {versionFacts.length === 0 ? null : (
                  <span className="min-w-0 shrink-2 truncate">{` · ${versionFacts.join(" · ")}`}</span>
                )}
              </TooltipTrigger>
              <TooltipPopup>{[versionWord, ...releaseFacts].join(" · ")}</TooltipPopup>
            </Tooltip>
          </span>
        )}
        {(runOnly ? [] : facts).map((fact, index) => (
          // A narrow row keeps its version and gives up its further facts: cut to nothing they would
          // leave only their dots, and the place's page says them whole.
          <span
            className={cn(
              "contents",
              density === "row" &&
                (versionWord !== undefined || line.run !== undefined) &&
                "@max-md/place:hidden",
            )}
            key={`${String(index)}:${fact}`}
          >
            {index === 0 && versionWord === undefined ? null : <Sep />}
            <span className="min-w-0 shrink-2 truncate text-muted-foreground">{fact}</span>
          </span>
        ))}
        {line.run !== undefined ? (
          // At the line's end, where a first release's row draws it. A narrow line keeps the version
          // and the meter: the count folds first, the bar showing the same steps, then the clock.
          <span
            className={cn(
              "ms-auto flex shrink-0 items-center gap-x-2 ps-2",
              density === "compact" &&
                "@max-[18.5rem]/line:**:data-run-count:hidden @max-[15.5rem]/line:**:data-run-clock:hidden",
              density === "row" && "@max-md/place:**:data-run-count:hidden",
            )}
            data-zerops-place-run=""
          >
            <RunMeter meter={line.run} since={line.clock?.since} />
          </span>
        ) : line.clock === undefined ? null : (
          <PlaceClock since={line.clock.since} />
        )}
        {address === undefined ? null : (
          <>
            {header ? <Sep /> : null}
            <Tooltip>
              <TooltipTrigger
                render={
                  <InlineButton
                    aria-label={opensAt(address.host)}
                    className={cn(
                      "relative z-10",
                      // Its slot is the line's end: what runs reads first, and the address closes it.
                      density === "compact"
                        ? "@container ms-2 min-w-4 grow basis-0 justify-end"
                        : density === "row"
                          ? "ms-auto min-w-0 shrink"
                          : "min-w-0 shrink",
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
              <TooltipPopup>{opensAt(address.host)}</TooltipPopup>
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
          "@container/place relative flex min-h-8 min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-control text-body",
          // What opens answers the pointer as a list's row does; its address and its verbs are
          // their own presses and leave it still.
          opens &&
            "-mx-2 px-2 transition-colors duration-150 any-hover:has-[[data-zerops-place-name]:hover]:bg-item-hover has-[[data-zerops-place-name]:active]:bg-item-hover has-[[data-zerops-place-name]:focus-visible]:bg-item-hover motion-reduce:transition-none",
        )}
        data-zerops-place-line="row"
        data-zerops-place={line.kind}
      >
        {dot}
        {name}
        <span className="flex min-w-0 flex-1 items-center gap-x-2 whitespace-nowrap">{words}</span>
        {drawsTiles ? (
          // Where the line is narrow its tiles take a line of their own under its words, indented
          // past the dot: how it stands and what it runs read whole.
          <span
            className="relative z-10 flex min-w-0 shrink-0 flex-wrap items-center justify-end gap-2 empty:hidden @max-md/place:order-last @max-md/place:basis-full @max-md/place:justify-start @max-md/place:ps-4"
            data-zerops-place-tiles=""
          >
            {tiles}
          </span>
        ) : null}
        {trailing === undefined || trailing === null ? null : (
          <span className="relative z-10 flex shrink-0 items-center">{trailing}</span>
        )}
        {opens ? (
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        ) : null}
        {sites === undefined ? null : (
          // Under the place's name, past its dot: many sites never crowd how it stands.
          <span
            className="relative z-10 order-last flex min-w-0 basis-full flex-wrap items-center gap-x-2 gap-y-1 ps-4 pt-1 pb-1 empty:hidden"
            data-zerops-place-sites=""
          >
            {sites}
          </span>
        )}
      </div>
    );
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-y-0.5 text-body",
        // Beside a page's title the line may wrap; in a card's or a panel's column it stays one
        // line, its facts and address cut at the column's edge.
        header ? "flex-wrap gap-x-2" : "gap-x-1 whitespace-nowrap",
        // Under way, its own width is the measure of what it folds.
        runOnly && "@container/line w-full",
      )}
      data-zerops-place-line={density}
      data-zerops-place={line.kind}
    >
      {dot}
      {name}
      {words}
      {drawsTiles && !header ? (
        // Its slot is the line's end, as the address's was: what runs reads first.
        <span className="relative z-10 ms-auto flex min-w-0 shrink ps-2" data-zerops-place-tiles="">
          {tiles}
        </span>
      ) : null}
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
    // Its clock stands beside its word as the run meter's does, no separator between (§1).
    <span className="shrink-0 text-muted-foreground tabular-nums">
      {formatElapsed(nowMs - since)}
    </span>
  );
}
