/**
 * The line (`projectLine`), drawn: a picture of where a project's changes are. Its stations stand
 * on one horizontal track, by name; the changes between them are beads; a count stands under each
 * segment.
 *
 * The picture shows and never acts for a place: no address, no verb — those are the project's
 * Places and the place's page. A bead names its change on hover and focus and opens it when
 * pressed.
 *
 * On the Board (`surface="page"`) the line is the band across its changes, with no box of its
 * own. In a Mate's panel (`surface="panel"`) it is a card of its own. Its height is the same in
 * every state, and `held` keeps its shape (names, track, dots, no bead) while the project's reads
 * have not answered. Under 700 px of its own width it is compact: short captions, the same beads
 * (a container query; a Mate's Code page).
 *
 * Props: `view` (`projectLine(…)`; `undefined` while the project is unread: it holds the line's
 * height, nothing drawn); `held`; `onOpenChange(pull, from)` (a bead: the change's review);
 * `surface`; `board` (a panel's picture: the way to the whole picture, the project's Board, in
 * its corner).
 */
import { Link } from "@tanstack/react-router";
import { Maximize2Icon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import {
  Caption,
  LineLegend,
  LineNode,
  LineRail,
  lineColumns,
  SegmentBeads,
  STATION_NAME,
  useTrackWidths,
  type OpenLineChange,
} from "./ProjectLineParts";
import type { ProjectLineView } from "./projectLine.logic";

/** The corner door's words: every Mate's changes stand on the project's Board. */
const OPEN_THE_BOARD = "Open the Board";

interface ProjectLineProps {
  readonly view: ProjectLineView | undefined;
  /** The project's reads have not answered: the line's shape alone. */
  readonly held?: boolean | undefined;
  readonly onOpenChange: OpenLineChange;
  readonly surface?: "page" | "panel" | undefined;
  /** The project whose Board the corner door opens; none, no door. */
  readonly board?: { readonly groupId: string } | undefined;
}

const UNREAD: ProjectLineView = { stations: [], segments: [] };

/**
 * The line's ground and the inks mixed from it: the track, a faint dash, a count's chip. A bead
 * is cut out of the track by a ring of the ground. Its width is a container: under 700 px it is
 * compact.
 */
const LINE =
  "@container/line relative min-w-0 [--ln-chip:color-mix(in_oklab,var(--foreground)_9%,var(--ln-ground))] [--ln-faint:color-mix(in_oklab,var(--foreground)_20%,var(--ln-ground))] [--ln-ground:var(--card)] [--ln-track:color-mix(in_oklab,var(--foreground)_30%,var(--ln-ground))]";

/** 104 px in every state as a card of its own, 98 px as a band in another card. */
const PICTURE = {
  card: "box-border grid h-[104px] min-w-0 pt-4 pr-6 pl-7 sm:@max-[700px]/line:px-5 max-sm:px-4",
  band: "box-border grid h-[98px] min-w-0 px-4.5 pt-3.5",
};

/** A station's name, the track, the count: 20, 16 and 16 px, 8 px between. */
const COLUMN = "relative grid min-w-0 grid-rows-[20px_16px_16px] content-start gap-y-2";

export function ProjectLine({
  view,
  held = false,
  onOpenChange,
  surface = "page",
  board,
}: ProjectLineProps) {
  const band = surface === "page";
  const line = (
    <div
      aria-busy={held || view === undefined ? true : undefined}
      aria-label="Where each change is"
      className={LINE}
      data-zerops-surface="project-line"
      role="group"
    >
      <LinePicture band={band} held={held} onOpenChange={onOpenChange} view={view} />
      {view?.legend !== undefined && !held ? (
        <LineLegend band={band} beads={view.segments[0]?.beads ?? []} legend={view.legend} />
      ) : null}
      {board === undefined ? null : (
        // In the corner under production, which holds no word: a panel is too narrow to clear
        // its name.
        <span className="absolute right-1.5 bottom-1.5 z-1 flex">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={OPEN_THE_BOARD}
                  render={<Link params={{ groupId: board.groupId }} to="/group/$groupId/board" />}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <Maximize2Icon aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup side="top">{OPEN_THE_BOARD}</TooltipPopup>
          </Tooltip>
        </span>
      )}
    </div>
  );
  // In a panel it is a card of its own; in a band it is the band's.
  return band ? line : <Card variant="flat">{line}</Card>;
}

/** The picture itself: the stations, the track, the beads, a count under each segment. */
function LinePicture({
  view,
  held,
  band,
  onOpenChange,
}: {
  readonly band: boolean;
  readonly view: ProjectLineView | undefined;
  readonly held: boolean;
  readonly onOpenChange: OpenLineChange;
}) {
  const { stations, segments } = view ?? UNREAD;
  const [widths, track] = useTrackWidths(segments.length);
  return (
    <div className={`${PICTURE[band ? "band" : "card"]} ${lineColumns(stations.length)}`}>
      {stations.map((station, at) => {
        const segment = segments[at];
        return (
          <div className={COLUMN} data-kind={station.kind} key={station.kind}>
            <span className={station.kind === "main" ? `${STATION_NAME} font-mono` : STATION_NAME}>
              {station.name}
            </span>
            <div
              className="relative min-w-0"
              ref={(element) => {
                track(at, element);
              }}
            >
              {segment === undefined ? null : <LineRail track={held ? "solid" : segment.track} />}
              <LineNode node={held ? "solid" : station.node} />
              {segment === undefined || held ? null : (
                <SegmentBeads
                  onOpenChange={onOpenChange}
                  segment={segment}
                  width={widths[at] ?? 0}
                />
              )}
            </div>
            {/* Under the track: a segment's count. */}
            <div className="grid min-w-0 content-start justify-items-start pe-4.5 @max-[700px]/line:pe-2">
              {held || segment === undefined ? null : <Caption segment={segment} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}
