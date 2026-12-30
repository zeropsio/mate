/**
 * A place on the project page (`ProjectPlaceRow`): Production or a Stage as one of the page's rows.
 */
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { PageRow, RowOpens, RowSeat } from "~/components/settingsNext/pageRows";
import { placePageLocation } from "~/components/settingsNext/settingsNext.logic";
import { InlineButton } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

import type { PlaceLine as PlaceLineData } from "../projects/projectCard.logic";
import { PlaceClock } from "../system/PlaceLine";
import { placeLineView } from "../system/PlaceLine.logic";
import { RunMeter } from "../system/RunMeter";

/**
 * A place as one of the project page's rows (`PageRow`): its dot in the mark's seat — green runs,
 * amber behind or missing a value, red failed, blue under way, hollow where nothing runs — its
 * name, and beside it what it runs and when (`says`, else its version and facts); what is not calm
 * stands on the line under the name, a failure's reason in red, a run with its meter. A phone says
 * what it runs on that line where nothing else stands there. Its doors are what is reached from it
 * most (on a phone, words on its name's line), its fix stands before them (under its words on a
 * phone), and its app's tiles take a line of their own under its words.
 */
export function ProjectPlaceRow({
  line,
  groupId,
  tiles,
  sites,
  sited = false,
  trailing,
  says,
  behind,
  onOpen,
}: {
  readonly line: PlaceLineData;
  /** Its project: with it, and the line's `projectId`, the row opens the place's page. */
  readonly groupId?: string | undefined;
  /** A fix where it is not well, or a release's progress: before its doors, under its words on a phone. */
  readonly tiles?: ReactNode;
  /** Its app's tiles (`PlaceSitesLine`), on a line of their own under its words. */
  readonly sites?: ReactNode;
  /** Its sites are drawn elsewhere: the row prints no address. */
  readonly sited?: boolean;
  /** Its doors (`PlaceDoors`, `look="row"`). */
  readonly trailing?: ReactNode;
  /** What a calm place runs and when (`VersionSays`), in place of its version and facts. */
  readonly says?: ReactNode;
  /** A Stage behind what it builds from, in words: an amber dot. */
  readonly behind?: string | undefined;
  /** The row's press where it opens no place's page: a run's steps. */
  readonly onOpen?: (() => void) | undefined;
}) {
  const view = placeLineView(line);
  const phone = useIsMobile();
  const navigate = useNavigate();
  const projectId = line.projectId;
  const page =
    groupId === undefined || projectId === undefined
      ? undefined
      : placePageLocation(groupId, projectId);
  const press =
    onOpen ??
    (page === undefined
      ? undefined
      : () => {
          void navigate(page);
        });
  const drawsTiles = tiles !== undefined && tiles !== null;
  const address = drawsTiles || sited || sites !== undefined ? undefined : view.address;
  const [versionWord, ...releaseFacts] = view.addressLine.slice(1);
  const facts = [
    ...(versionWord === undefined ? [] : [versionWord]),
    ...releaseFacts,
    ...view.facts,
  ];
  const standing =
    says !== undefined && view.pill === undefined ? (
      says
    ) : facts.length === 0 && address === undefined ? undefined : (
      <span className="flex min-w-0 items-center gap-x-1.5 text-muted-foreground">
        {facts.map((fact, index) => (
          <span className="min-w-0 truncate first:shrink-0" key={`${String(index)}:${fact}`}>
            {fact}
          </span>
        ))}
        {address === undefined ? null : (
          <span className="relative z-2 flex min-w-0">
            <InlineButton
              aria-label={`Open ${view.title} at ${address.host}`}
              data-zerops-place-address=""
              render={<a href={address.url} rel="noreferrer" target="_blank" />}
              tone="muted"
            >
              <span className="truncate">{address.host}</span>
              <ArrowUpRightIcon aria-hidden="true" />
            </InlineButton>
          </span>
        )}
      </span>
    );
  const note = behind ?? view.pill?.word;
  const running = line.run !== undefined || line.clock !== undefined;
  const said =
    note === undefined && !running ? undefined : (
      <span className="flex min-w-0 items-center gap-x-2">
        {note === undefined ? null : (
          <span className={cn("min-w-0", view.tone === "danger" && "text-status-failed-text")}>
            {note}
          </span>
        )}
        {line.run !== undefined ? (
          <span className="flex shrink-0 items-center gap-x-2" data-zerops-place-run="">
            <RunMeter meter={line.run} since={line.clock?.since} />
          </span>
        ) : line.clock === undefined ? null : (
          <PlaceClock since={line.clock.since} />
        )}
      </span>
    );
  const tone = behind === undefined ? view.tone : "warning";
  const label = behind ?? view.pill?.word ?? view.state ?? view.facts[0] ?? view.title;
  return (
    <div data-zerops-place={line.kind} data-zerops-place-line="row">
      <PageRow
        badges={phone ? undefined : standing}
        below={sites}
        end={press === undefined ? undefined : <RowOpens />}
        fix={drawsTiles ? tiles : undefined}
        lead={
          <RowSeat>
            {tone === "neutral" ? (
              <Dot aria-label={label} hollow />
            ) : (
              <Dot aria-label={label} pulse={tone === "info"} tone={tone} />
            )}
          </RowSeat>
        }
        line={said ?? (phone ? standing : undefined)}
        onPress={press}
        reach={trailing ?? undefined}
        title={view.title}
      />
    </div>
  );
}
