/**
 * An exploration, drawn only by its flow (`design-work-track.html`): where this Mate's latest
 * change is, in the conversation's top bar, so its addresses are one press away — Draft, Preview,
 * Stage, Production, the stop it stands at, and each stop's address as a press that opens the site.
 * A first-time person built an app and could not find its public stage address; the bar names the
 * Mate and what waits on the person, and is where they look.
 *
 * Two looks are weighed. `beads`: four beads inline in the bar after the Mate's name and its
 * Review, the stop it stands at named, each bead a press to its site. `pill`: one small pill there,
 * the stop's name with the same beads in small, that opens the track with every address.
 *
 * Nothing here decides: the track arrives as words (`WorkTrackView`). No route draws it yet.
 */
import { ArrowUpRightIcon, ChevronDownIcon } from "lucide-react";
import { Fragment } from "react";

import { cn } from "~/lib/utils";

import { WorkspacePageHeader } from "../../WorkspacePageHeader";
import { HeaderLinksView, SitesButtonView } from "../../chat/ChatHeaderLinks";
import { Button, InlineButton } from "../../ui/button";
import { Dot } from "../../ui/dot";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { MateFace } from "../primitives";
import { BoardDoor } from "../projectAutomation/BoardDoor";
import { HeaderReviewDoor } from "../SidebarProjectReview";
import type { MateHeaderReview } from "../SidebarProjectReview.logic";

/** One stop of the track, as the bar says it. */
export interface WorkStop {
  readonly id: "draft" | "preview" | "stage" | "production";
  /** "Draft", "Preview", "Stage", "Production". */
  readonly name: string;
  /**
   * `passed`: the change went through it; `here`: where it stands now; `ahead`: not there yet;
   * `none`: the application has no such place (no stage).
   */
  readonly at: "passed" | "here" | "ahead" | "none";
  /** What it runs, or what it is doing: "v0.4.2", "Building". */
  readonly note?: string | undefined;
  /** Its site, opened beside the conversation; none where nothing is served there. */
  readonly address?: { readonly host: string; readonly url: string } | undefined;
}

/** Where this Mate's latest change is; `change` absent: it has made nothing yet. */
export interface WorkTrackView {
  readonly change?: string | undefined;
  /** The bar's word for where it is: "Preview", "Live", "Merged, not released yet". */
  readonly where: string;
  readonly stops: ReadonlyArray<WorkStop>;
}

const BEAD_TONE = { passed: "success", here: "info", ahead: "neutral", none: "neutral" } as const;

/** A stop's bead: filled where the change went, ringed ahead, pulsing where it stands and works. */
function Bead({ stop, size = "md" }: { readonly stop: WorkStop; readonly size?: "sm" | "md" }) {
  return stop.at === "ahead" || stop.at === "none" ? (
    <Dot hollow size={size} tone="neutral" />
  ) : (
    <Dot size={size} tone={BEAD_TONE[stop.at]} />
  );
}

/** What a stop says beside its name: where the change is there, what it runs. */
function stopWords(stop: WorkStop): string {
  if (stop.at === "none") return `No ${stop.name.toLowerCase()} environment`;
  if (stop.at === "ahead") return "Not there yet";
  const where = stop.at === "here" ? "Here" : "Went through";
  return stop.note === undefined ? where : `${where} · ${stop.note}`;
}

/** The stop the change stands at, else none. */
const hereOf = (track: WorkTrackView) => track.stops.find((stop) => stop.at === "here");

/** The track between two beads: drawn through where the change went, faint ahead. */
function TrackLink({ on }: { readonly on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "h-0.5 w-2.5 shrink-0 rounded-full",
        on ? "bg-status-ok/60" : "bg-foreground/15",
      )}
    />
  );
}

/** Variant 1: the four beads inline in the bar, each a press to its site, the stop it stands at named. */
export function WorkTrackBeads({ track }: { readonly track: WorkTrackView }) {
  const here = hereOf(track);
  const stops = track.stops.filter((stop) => stop.at !== "none");
  return (
    <span
      aria-label="Where your latest change is"
      className="flex min-w-0 items-center gap-2"
      data-zerops-surface="work-track-beads"
      role="group"
    >
      <span className="flex items-center gap-1">
        {stops.map((stop, at) => (
          <Fragment key={stop.id}>
            {at === 0 ? null : <TrackLink on={stop.at === "passed" || stop.at === "here"} />}
            <Tooltip>
              <TooltipTrigger
                render={
                  stop.address === undefined ? (
                    <span
                      aria-label={`${stop.name}: ${stopWords(stop)}`}
                      className="flex size-5 items-center justify-center rounded-control outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      role="img"
                      tabIndex={0}
                    />
                  ) : (
                    <Button
                      aria-label={`Open ${stop.name} at ${stop.address.host}`}
                      render={<a href={stop.address.url} rel="noreferrer" target="_blank" />}
                      size="icon-xs"
                      variant="ghost"
                    />
                  )
                }
              >
                <Bead stop={stop} />
              </TooltipTrigger>
              <TooltipPopup side="bottom">
                <span className="grid gap-0.5 py-0.5 text-left">
                  <span className="font-medium text-foreground">
                    {stop.name} · {stopWords(stop)}
                  </span>
                  <span className="text-muted-foreground">
                    {stop.address === undefined ? "No address yet" : `${stop.address.host} ↗`}
                  </span>
                </span>
              </TooltipPopup>
            </Tooltip>
          </Fragment>
        ))}
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-line max-sm:hidden">
        <span className="shrink-0 text-foreground">{track.where}</span>
        {here?.address === undefined ? null : (
          <InlineButton
            aria-label={`Open ${here.name} at ${here.address.host}`}
            className="min-w-0"
            render={<a href={here.address.url} rel="noreferrer" target="_blank" />}
            tone="muted"
          >
            <span className="truncate">{here.address.host}</span>
            <ArrowUpRightIcon aria-hidden="true" />
          </InlineButton>
        )}
      </span>
    </span>
  );
}

/** Variant 2: one pill in the bar — the stop it stands at — opening the track with every address. */
export function WorkTrackPill({
  track,
  defaultOpen = false,
}: {
  readonly track: WorkTrackView;
  readonly defaultOpen?: boolean;
}) {
  const word = track.where;
  const stops = track.stops.filter((stop) => stop.at !== "none");
  return (
    <Popover defaultOpen={defaultOpen}>
      <PopoverTrigger
        render={
          <Button
            aria-label={`Where your latest change is: ${word}`}
            data-zerops-surface="work-track-pill"
            size="sm"
            variant="sidebar"
          />
        }
      >
        <span aria-hidden="true" className="flex items-center gap-0.5">
          {stops.map((stop) => (
            <Bead key={stop.id} size="sm" stop={stop} />
          ))}
        </span>
        <span className="text-line">{word}</span>
        <ChevronDownIcon className="size-3 shrink-0 opacity-70" />
      </PopoverTrigger>
      <PopoverPopup align="start" padding="compact" side="bottom" sideOffset={6} width="md">
        <div className="grid gap-2 px-3 py-1" data-zerops-surface="work-track-popover">
          <Text render={<p />} variant="label">
            {track.change === undefined ? "Nothing made yet" : track.change}
          </Text>
          <ol className="m-0 grid list-none gap-0.5 p-0">
            {track.stops.map((stop, at) => (
              <li className="relative flex min-w-0 items-start gap-3 py-1.5" key={stop.id}>
                <span className="relative flex h-5 w-2 shrink-0 items-center justify-center">
                  <Bead stop={stop} />
                  {at === track.stops.length - 1 ? null : (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute top-4 -bottom-6 left-0.75 w-0.5 rounded-full",
                        stop.at === "passed" ? "bg-status-ok/70" : "bg-foreground/25",
                      )}
                    />
                  )}
                </span>
                <span className="grid min-w-0 flex-1">
                  <span className="flex min-w-0 items-baseline gap-2 text-body">
                    <span
                      className={cn(
                        "shrink-0 font-medium",
                        stop.at === "ahead" || stop.at === "none"
                          ? "text-muted-foreground"
                          : "text-foreground",
                      )}
                    >
                      {stop.name}
                    </span>
                    <Text render={<span />} truncate variant="remark">
                      {stopWords(stop)}
                    </Text>
                  </span>
                  {stop.address === undefined ? null : (
                    <InlineButton
                      aria-label={`Open ${stop.name} at ${stop.address.host}`}
                      className="min-w-0 justify-self-start"
                      render={<a href={stop.address.url} rel="noreferrer" target="_blank" />}
                      tone="muted"
                    >
                      <span className="truncate">{stop.address.host}</span>
                      <ArrowUpRightIcon aria-hidden="true" />
                    </InlineButton>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/**
 * The conversation's top bar as the product draws it for a Mate in a project — its face and
 * name, its Review, then Board, Project and Sites at the end — with the track in the look weighed.
 */
export function WorkTrackBar({
  look,
  track,
  review,
  open = false,
}: {
  readonly look: "beads" | "pill";
  readonly track: WorkTrackView;
  /** What the Mate's Review pill holds; absent, none. */
  readonly review?: MateHeaderReview | undefined;
  /** The pill's track stands open, as a press opens it. */
  readonly open?: boolean;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <WorkspacePageHeader className="relative bg-toolbar text-toolbar-foreground" data-chat-header>
        <div className="@container/header-actions flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <MateFace size={24} state="idle" tint="sky" />
            <span className="shrink-0 text-body font-medium">Wren</span>
            {review === undefined ? null : (
              <HeaderReviewDoor groupId="plant-shop" review={review} />
            )}
            {look === "beads" ? (
              <WorkTrackBeads track={track} />
            ) : (
              <WorkTrackPill defaultOpen={open} track={track} />
            )}
          </span>
          <div className="flex shrink-0 items-center justify-end gap-1 pr-9.25 sm:pr-14.25">
            <HeaderLinksView
              board={<BoardDoor count={undefined} groupId="plant-shop" place="header" />}
              onOpenProject={() => {}}
              page={{ kind: "page", groupId: "plant-shop", projectName: "Plant shop" }}
              sites={<SitesButtonView />}
            />
          </div>
        </div>
      </WorkspacePageHeader>
    </div>
  );
}
