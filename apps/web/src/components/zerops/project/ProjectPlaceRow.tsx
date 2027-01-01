/**
 * A place on the project page (`ProjectPlaceRow`): Production or a Stage as one of the page's rows.
 */
import { MOVED_AWAY, PLACE_MOVED_AWAY_LINE } from "@t3tools/client-runtime/zerops/movedAway";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRightIcon, FlaskConicalIcon, RocketIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { PageRow, RowOpens } from "~/components/settingsNext/pageRows";
import { placePageLocation } from "~/components/settingsNext/settingsNext.logic";
import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { LogoTile } from "~/components/ui/logo-tile";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

import type { PlaceLine as PlaceLineData } from "../projects/projectCard.logic";
import { PlaceClock } from "../system/PlaceLine";
import { placeLineView } from "../system/PlaceLine.logic";
import { RunMeter } from "../system/RunMeter";

/** What stands before a place's name, so every row of the page starts its words on one edge. */
export function PlaceTile({ kind }: { readonly kind: PlaceLineData["kind"] }) {
  return <LogoTile>{kind === "production" ? <RocketIcon /> : <FlaskConicalIcon />}</LogoTile>;
}

/**
 * A place another organization has now: its name, that it moved, and what that means here. The row
 * opens its page; `remove`, where the person may, leads to its removal on its settings.
 */
export function MovedPlaceRow({
  kind,
  title,
  onOpen,
  remove,
}: {
  readonly kind: PlaceLineData["kind"];
  readonly title: string;
  readonly onOpen?: (() => void) | undefined;
  /** The way to its removal, drawn as the press. */
  readonly remove?: ReactElement | undefined;
}) {
  return (
    <div data-zerops-place={kind} data-zerops-place-line="moved-away">
      <PageRow
        badges={<Badge>{MOVED_AWAY}</Badge>}
        end={onOpen === undefined ? undefined : <RowOpens />}
        fix={
          remove === undefined ? undefined : (
            <Button render={remove} size="sm" variant="secondary">
              Remove {title}…
            </Button>
          )
        }
        lead={<PlaceTile kind={kind} />}
        line={PLACE_MOVED_AWAY_LINE}
        onPress={onOpen}
        title={title}
      />
    </div>
  );
}

/**
 * A place as one of the project page's rows (`PageRow`): its mark, its name, and one line under it.
 * Calm, the line is what it runs and since when (`says`, else its version and facts); not calm, it
 * is what is wrong or under way — a failure's reason in red, what is behind or missing after an
 * amber dot, a run with its meter — and what it runs moves beside the name (a phone drops it). That
 * it runs has no mark: its app's button says it by opening. At its end its fix where it needs one,
 * then its doors with that button (`PlaceDoors`), which on a phone stand on a line under its words.
 */
export function ProjectPlaceRow({
  line,
  groupId,
  tiles,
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
  /** Its doors open its app: the row prints no address. */
  readonly sited?: boolean;
  /** Its doors (`PlaceDoors`, `look="row"`). */
  readonly trailing?: ReactNode;
  /** What a calm place runs and since when (`LiveSays`), in place of its version and facts. */
  readonly says?: ReactNode;
  /** A Stage behind what it builds from, in words, after an amber dot. */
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
  const address = drawsTiles || sited ? undefined : view.address;
  // The branch of the merged code is no fact a person reads: its version and time are.
  const [versionWord, ...releaseFacts] = view.addressLine
    .slice(1)
    .filter((word) => word !== "main");
  const facts = [
    ...(versionWord === undefined ? [] : [versionWord]),
    ...releaseFacts,
    ...view.facts,
  ];
  const standing =
    says !== undefined && (view.pill === undefined || behind !== undefined) ? (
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
  const tone = behind === undefined ? view.tone : "warning";
  const note = behind ?? view.pill?.word;
  const running = line.run !== undefined || line.clock !== undefined;
  const word =
    note === undefined && !running ? undefined : (
      <span className="flex min-w-0 items-center gap-x-2">
        {tone === "warning" ? <Dot tone="warning" /> : null}
        {tone === "info" && !running ? <Dot pulse tone="info" /> : null}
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
  const said =
    word === undefined || line.second === undefined ? (
      word
    ) : (
      <span className="flex min-w-0 flex-col gap-y-0.5">
        {word}
        <span className="break-words text-muted-foreground">{line.second}</span>
      </span>
    );
  return (
    <div data-zerops-place={line.kind} data-zerops-place-line="row">
      <PageRow
        badges={phone || said === undefined ? undefined : standing}
        below={phone ? (trailing ?? undefined) : undefined}
        end={press === undefined ? undefined : <RowOpens />}
        fix={drawsTiles ? tiles : undefined}
        lead={<PlaceTile kind={line.kind} />}
        line={said ?? standing}
        onPress={press}
        reach={phone ? undefined : (trailing ?? undefined)}
        title={view.title}
      />
    </div>
  );
}
