/**
 * Where a Mate's work stands, drawn in its conversation's top bar (`workTrack`). Its pill's face
 * is the pill's Review while something waits for the reader; otherwise the mini track — a dot per
 * stop — and the furthest stop its work has reached. The pill's popover is the track: the
 * project's line for this Mate at its head (`ProjectLine`), then each stop in order with this
 * Mate's changes that stand there, each row the press (`StandingRows`).
 *
 * Preview, Stage and Production show their addresses with the version they run.
 * What production does not run yet is a
 * count on the last line before it, with Review release where the reader may release.
 *
 * Past about 70% of the window the stops scroll inside the popover, the line staying put.
 */
import type { MateStandingLine } from "@t3tools/client-runtime/zerops";
import { ArrowUpRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "../../ui/badge";
import { Button, InlineButton } from "../../ui/button";
import { Dot } from "../../ui/dot";
import { Skeleton } from "../../ui/skeleton";
import { Text } from "../../ui/text";
import { placeLineView } from "../system/PlaceLine.logic";
import { ProjectLine } from "../system/ProjectLine";
import type { OpenLineChange } from "../system/ProjectLineParts";
import type { ProjectLineView } from "../system/projectLine.logic";
import { StandingRows } from "../ZeropsNextStepBanner";
import type { TrackDot, TrackStop, WorkTrack, WorkTrackInput } from "./workTrack.logic";

/** The project as the track reads it, and the doors its popover offers (`useMateWorkTrack`). */
export interface MateWorkTrack {
  /** `undefined` while the project's places or changes are unread. */
  readonly project: WorkTrackInput<MateStandingLine>["project"];
  /** The project's line for this Mate; `undefined` while unread, its shape held. */
  readonly line: ProjectLineView | undefined;
  readonly previews?: WorkTrackInput<MateStandingLine>["previews"];
  /** Opens the release's review. */
  readonly onRelease: ((from: HTMLElement) => void) | undefined;
}

/**
 * The pill's mini track: a dot per stop, filled where the work went, the stop it stands at in the
 * busy ink, ringed ahead. On the pill's blue it takes the pill's own ink.
 */
export function TrackDots({
  dots,
  ink = "state",
}: {
  readonly dots: WorkTrack<unknown>["dots"];
  readonly ink?: "state" | "current";
}) {
  return (
    <span aria-hidden="true" className="flex flex-none items-center gap-0.75">
      {dots.map(({ id, dot }) => (
        <TrackDotMark dot={dot} ink={ink} key={id} />
      ))}
    </span>
  );
}

function TrackDotMark({ dot, ink }: { readonly dot: TrackDot; readonly ink: "state" | "current" }) {
  if (dot === "ahead")
    return <Dot hollow size="sm" tone={ink === "current" ? "current" : "neutral"} />;
  if (ink === "current") return <Dot size="sm" tone="current" />;
  return <Dot size="sm" tone={dot === "here" ? "info" : "success"} />;
}

/** The popover's track: the line at its head, then every stop with what of this Mate's is there. */
export function WorkTrackBody({
  model,
  line,
  head,
  inventory,
  onOpenRow,
  onOpenChange,
  onRelease,
}: {
  readonly model: WorkTrack<MateStandingLine>;
  readonly line: ProjectLineView | undefined;
  /** What stands above the line: what waits for the reader, and its one press. */
  readonly head?: ReactNode;
  /** Work that is no draft yet, said under Draft. */
  readonly inventory?: ReactNode;
  readonly onOpenRow: (row: MateStandingLine, from: HTMLElement) => void;
  /** A bead on the line: its change's review. */
  readonly onOpenChange: OpenLineChange;
  readonly onRelease: ((from: HTMLElement) => void) | undefined;
}) {
  return (
    <div className="flex max-h-[70dvh] min-h-0 flex-col gap-2" data-zerops-surface="work-track">
      {head}
      <ProjectLine
        held={line === undefined}
        onOpenChange={onOpenChange}
        surface="panel"
        view={line}
      />
      {/* The stops scroll under the line, and a scroll that reaches their end stays here. */}
      <div className="-mx-3 min-h-0 overflow-y-auto overscroll-contain px-3">
        <ol aria-label="Where each change is" className="m-0 grid list-none gap-3 p-0 pt-1">
          {model.stops.map((stop) => (
            <li className="grid min-w-0 gap-1" data-zerops-track-stop={stop.id} key={stop.id}>
              {stop.previews?.length ? (
                stop.previews.map((preview) => (
                  <StopHead key={preview.key} preview={preview} stop={stop} />
                ))
              ) : (
                <StopHead stop={stop} />
              )}
              {stop.rows.length === 0 ? null : <StandingRows onOpen={onOpenRow} rows={stop.rows} />}
              {stop.id === "draft" ? inventory : null}
              {stop.release === undefined ? null : (
                <StopRelease onRelease={onRelease} release={stop.release} />
              )}
              {stop.quiet === undefined ||
              (stop.id === "draft" && inventory !== undefined) ? null : (
                <div>
                  <Text render={<p />} variant="remark">
                    {stop.quiet}
                  </Text>
                </div>
              )}
            </li>
          ))}
          {model.held ? (
            // Stage and Production are not read yet: their room, so nothing moves when they come.
            <li aria-hidden="true" className="grid gap-2 pt-1">
              <Skeleton className="h-3.5 w-24" surface="card" />
              <Skeleton className="h-3 w-40" surface="card" />
              <Skeleton className="mt-2 h-3.5 w-24" surface="card" />
              <Skeleton className="h-3 w-40" surface="card" />
            </li>
          ) : null}
        </ol>
      </div>
    </div>
  );
}

/** A stop's heading: its name, and a place's version and address once, on the same line. */
function StopHead({
  stop,
  preview,
}: {
  readonly stop: TrackStop<MateStandingLine>;
  readonly preview?: NonNullable<TrackStop<MateStandingLine>["previews"]>[number];
}) {
  const view = stop.place === undefined ? undefined : placeLineView(stop.place);
  const address = preview?.address ?? view?.address;
  const count = preview === undefined && stop.rows.length > 1 ? stop.rows.length : undefined;
  const facts =
    stop.id === "stage"
      ? view?.facts.join(" · ")
      : view?.version === undefined
        ? undefined
        : stop.activationTime;
  return (
    <div className="flex min-w-0 items-center gap-2 text-line leading-4.5">
      <span className="shrink-0 font-medium text-foreground">{stop.name}</span>
      {count === undefined ? null : (
        <span className="shrink-0 text-muted-foreground tabular-nums">{count}</span>
      )}
      {view?.pill === undefined ? null : <Badge tone={view.pill.tone}>{view.pill.word}</Badge>}
      {view?.version === undefined ? null : (
        <span className="shrink-0 font-mono text-muted-foreground">
          {stop.id === "production" ? `· ${view.version}` : view.version}
        </span>
      )}
      {view?.address !== undefined && view.tone === "success" && facts ? (
        <Text className="min-w-0" title={facts} truncate variant="note">
          {`· ${facts}`}
        </Text>
      ) : null}
      {preview?.title === undefined ? null : (
        <span className="min-w-0 truncate text-muted-foreground">· {preview.title}</span>
      )}
      {preview?.words === undefined ? null : (
        <span className="shrink-0 text-muted-foreground">· {preview.words}</span>
      )}
      {address === undefined ? null : (
        <span
          className={
            preview === undefined
              ? "ms-auto flex min-w-0 justify-end"
              : "ms-auto flex min-w-0 shrink-[100] justify-end"
          }
        >
          <InlineButton
            aria-label={`Open ${stop.name} at ${address.host}`}
            className="min-w-0 shrink"
            render={<a href={address.url} rel="noreferrer" target="_blank" />}
            tone="muted"
          >
            <span className="truncate">{address.host}</span>
            <ArrowUpRightIcon aria-hidden="true" />
          </InlineButton>
        </span>
      )}
    </div>
  );
}

/** What production does not run yet, or the release on its way, with its one press. */
function StopRelease({
  release,
  onRelease,
}: {
  readonly release: NonNullable<TrackStop<MateStandingLine>["release"]>;
  readonly onRelease: ((from: HTMLElement) => void) | undefined;
}) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3">
      <Text render={<p />} truncate variant="remark">
        {release.words}
      </Text>
      {release.verb === undefined || onRelease === undefined ? null : (
        <Button
          onClick={(event) => {
            onRelease(event.currentTarget);
          }}
          size="sm"
          variant="secondary"
        >
          {release.verb}
        </Button>
      )}
    </div>
  );
}
