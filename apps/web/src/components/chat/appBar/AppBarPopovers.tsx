/**
 * What the app bar's Mate and crew parts open.
 *
 * - The Mate's popover: its work by stop, as a list. Each stop is headed by its dot, its name and
 *   its count; each work is one row: the Mate's face (the builder's where one crewmate builds it
 *   alone), the title, the crew's faces and meter where a crew builds it, the five-stop line and
 *   what it needs as one word at the row's end, and the open-in-panel press where a Draft's site
 *   answers. A row goes to its card, where the ask and its answers stand. Its last press, under a
 *   rule, archives the Mate's conversation and starts a fresh one, for its owner.
 * - The crew's popover: the crew at work by name, its task with its meter, its seats in the order
 *   the work flows. A face opens that crewmate's conversation; the head's press opens the Crew tab.
 */
import { STOP_WORDS } from "@t3tools/client-runtime/zerops";
import { CREW_KIND_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  MATE_BAR_WORDS,
  type MateBarCrew,
  type MateBarSeat,
} from "@t3tools/client-runtime/zerops/mateBar";
import { ArchiveIcon, PanelRightIcon, SquareKanbanIcon } from "lucide-react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Meter } from "~/components/ui/meter";
import { PopoverClose } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { Stops, type StopIndex } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateFace, PersonAvatar } from "~/components/zerops/primitives";
import { cn } from "~/lib/utils";

import type { BarFace } from "./AppBar";

/** One work in the Mate's popover. */
export interface MatePopoverRow {
  readonly key: string;
  readonly title: string;
  readonly stop: StopIndex;
  /** It waits on the reader: its need word and its line's mark in the attention ink. */
  readonly waits: boolean;
  /** What it needs, as one word ("Answer", "Accept", "Merge"); `null`: nothing of the reader's. */
  readonly need: string | null;
  /** Who leads the row: the Mate, or the one crewmate who builds it alone. */
  readonly face: BarFace;
  /** The crew building it, with its pieces in. */
  readonly crew: {
    readonly name: string;
    readonly seats: ReadonlyArray<MateBarSeat>;
    readonly meter: { readonly done: number; readonly total: number } | null;
  } | null;
  /** Opens the Draft's site beside the chat, where it answers. */
  readonly onSite: (() => void) | null;
  /** Goes to its card in the conversation. */
  readonly onOpen: () => void;
}

export interface MatePopoverGroup {
  readonly stop: 1 | 2;
  readonly rows: ReadonlyArray<MatePopoverRow>;
}

/** A small stack of faces, overlapping a little, each in its mood. */
function Faces({ seats }: { readonly seats: ReadonlyArray<MateBarSeat> }) {
  return (
    <span className="flex shrink-0 items-center">
      {seats.map((seat, index) => (
        <span className={index === 0 ? "flex" : "-ms-0.75 flex"} key={seat.handle}>
          <MateFace
            shape={seat.shape}
            size={16}
            state={seat.asks ? "needs" : seat.working ? "working" : "idle"}
            tint={seat.tint}
          />
        </span>
      ))}
    </span>
  );
}

function PiecesMeter({
  meter,
}: {
  readonly meter: { readonly done: number; readonly total: number };
}) {
  const said = MATE_BAR_WORDS.piecesIn(meter.done, meter.total);
  return (
    <span className="flex shrink-0 items-center gap-2 text-line text-muted-foreground tabular-nums">
      <span className="flex w-10">
        <Meter label={said} size="sm" value={meter.total === 0 ? 0 : meter.done / meter.total} />
      </span>
      {`${String(meter.done)}/${String(meter.total)}`}
    </span>
  );
}

export function MatePopover({
  mateName,
  groups,
  onStartFresh = null,
}: {
  readonly mateName: string;
  readonly groups: ReadonlyArray<MatePopoverGroup>;
  readonly onStartFresh?: (() => void) | null;
}) {
  const anySite = groups.some((group) => group.rows.some((row) => row.onSite !== null));
  return (
    <div
      aria-label={MATE_BAR_WORDS.mateSaid(mateName)}
      className="grid w-174 max-w-full gap-2.5 py-1"
    >
      {groups.map((group) => {
        if (group.rows.length === 0) return null;
        const waits = group.rows.some((row) => row.waits);
        const name = STOP_WORDS[group.stop];
        return (
          <section className="grid gap-0.5" key={group.stop}>
            <h4 className="flex h-7 items-center gap-2 px-2 text-caption">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5",
                  waits ? "text-status-attention-text" : "text-muted-foreground",
                )}
              >
                <Badge aria-label={name} dot tone={waits ? "warning" : "neutral"} />
                {name}
              </span>
              <Badge count tone={waits ? "warning" : "neutral"}>
                {group.rows.length}
              </Badge>
            </h4>
            <ul className="grid">
              {group.rows.map((row) => (
                <li
                  className={cn(
                    "relative grid min-h-11 items-center gap-3 rounded-control ps-2 pe-1.5 pointer-fine:hover:bg-item-hover",
                    anySite
                      ? "grid-cols-[24px_minmax(0,1fr)_auto_184px_32px]"
                      : "grid-cols-[24px_minmax(0,1fr)_auto_184px]",
                  )}
                  key={row.key}
                >
                  <span className="flex justify-center">
                    <MateFace
                      shape={row.face.shape}
                      size={24}
                      state={row.face.state}
                      tint={row.face.tint}
                    />
                  </span>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <PopoverClose
                          onClick={row.onOpen}
                          render={
                            <Button
                              className="min-w-0 justify-self-start after:absolute after:inset-0"
                              variant="bare"
                            />
                          }
                        />
                      }
                    >
                      <Text render={<span />} truncate variant="heading">
                        {row.title}
                      </Text>
                    </TooltipTrigger>
                    <TooltipPopup side="bottom">{MATE_BAR_WORDS.showInConversation}</TooltipPopup>
                  </Tooltip>
                  <span className="flex items-center gap-2.5">
                    {row.crew === null ? null : (
                      <>
                        <Faces seats={row.crew.seats} />
                        {row.crew.meter === null ? null : <PiecesMeter meter={row.crew.meter} />}
                      </>
                    )}
                  </span>
                  <span className="flex min-w-0 items-center justify-between gap-3">
                    <span className="flex shrink-0">
                      <Stops
                        at={row.stop}
                        said={STOP_WORDS[row.stop]}
                        stops={STOP_WORDS}
                        tone={row.waits ? "warning" : "info"}
                      />
                    </span>
                    {row.need === null ? null : (
                      <span
                        className={cn(
                          "min-w-0 truncate text-line font-medium",
                          row.waits ? "text-status-attention-text" : "text-muted-foreground",
                        )}
                      >
                        {row.need}
                      </span>
                    )}
                  </span>
                  {anySite ? (
                    row.onSite === null ? (
                      <span />
                    ) : (
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <PopoverClose
                              aria-label={MATE_BAR_WORDS.openItsSite}
                              onClick={row.onSite}
                              render={
                                <Button className="relative z-1" size="icon-sm" variant="ghost" />
                              }
                            />
                          }
                        >
                          <PanelRightIcon aria-hidden="true" />
                        </TooltipTrigger>
                        <TooltipPopup side="bottom">{MATE_BAR_WORDS.openItsSite}</TooltipPopup>
                      </Tooltip>
                    )
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {onStartFresh === null ? null : (
        <>
          {groups.some((group) => group.rows.length > 0) ? <Separator /> : null}
          <PopoverClose
            data-zerops-start-fresh
            onClick={onStartFresh}
            render={<Button className="justify-self-start" size="sm" variant="ghost" />}
          >
            <ArchiveIcon aria-hidden="true" />
            {MATE_BAR_WORDS.startFresh}
          </PopoverClose>
        </>
      )}
    </div>
  );
}

/** A seat in the crew's picture: its face, its name; pressed, that crewmate's conversation. */
function Seat({ seat, onOpen }: { readonly seat: MateBarSeat; readonly onOpen: () => void }) {
  return (
    <PopoverClose onClick={onOpen} render={<Button className="flex" variant="bare" />}>
      <span className="grid w-15 justify-items-center gap-1 rounded-control pt-2 pb-1.5 text-caption font-medium text-foreground pointer-fine:hover:bg-item-hover">
        <MateFace
          shape={seat.shape}
          size={32}
          state={seat.asks ? "needs" : seat.working ? "working" : "idle"}
          tint={seat.tint}
        />
        {seat.name}
      </span>
    </PopoverClose>
  );
}

/** Between two of the picture's groups: the track the work takes. */
function Track() {
  return <span aria-hidden="true" className="mt-12 h-px w-3.5 flex-none bg-foreground/18" />;
}

export function CrewPopover({
  crew,
  you,
  onOpenSeat,
  onOpenTab,
  onOpenTask,
}: {
  readonly crew: MateBarCrew;
  /** The person, where nobody sits in Reviews: a finished piece comes to them. */
  readonly you: { readonly name: string } | null;
  readonly onOpenSeat: (handle: string) => void;
  readonly onOpenTab: (() => void) | undefined;
  readonly onOpenTask: () => void;
}) {
  const lead = crew.seats.find((seat) => seat.lead);
  const builders = crew.seats.filter((seat) => !seat.lead);
  const group = (word: string, seats: React.ReactNode) => (
    <div className="grid justify-items-center gap-2">
      <Text render={<h4 />} variant="label">
        {word}
      </Text>
      <div className="flex gap-0.5">{seats}</div>
    </div>
  );
  return (
    <div aria-label={crew.name} className="grid">
      <div className="flex min-h-9 items-center gap-2.5 ps-2 pe-1 pb-1.5">
        {lead === undefined ? null : (
          <MateFace shape={lead.shape} size={20} state="idle" tint={lead.tint} />
        )}
        <Text className="min-w-0 flex-1" render={<h3 />} truncate variant="headline">
          {crew.name}
        </Text>
        {onOpenTab === undefined ? null : (
          <Tooltip>
            <TooltipTrigger
              render={
                <PopoverClose
                  aria-label={MATE_BAR_WORDS.openCrewTab}
                  onClick={onOpenTab}
                  render={<Button size="icon-sm" variant="ghost" />}
                />
              }
            >
              <PanelRightIcon aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup side="bottom">{MATE_BAR_WORDS.openCrewTab}</TooltipPopup>
          </Tooltip>
        )}
      </div>
      {crew.task === null ? null : (
        <PopoverClose
          onClick={onOpenTask}
          render={<Button className="flex w-full" variant="bare" />}
        >
          <span className="grid min-h-10 w-full grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-3 rounded-control px-3 pointer-fine:hover:bg-item-hover">
            <SquareKanbanIcon
              aria-hidden="true"
              className="size-4 justify-self-center text-muted-foreground"
            />
            <Text className="text-start" render={<span />} truncate variant="heading">
              {crew.task.title}
            </Text>
            {crew.meter === null ? null : <PiecesMeter meter={crew.meter} />}
          </span>
        </PopoverClose>
      )}
      <div className="flex items-start gap-1.5 px-2 pt-1.5 pb-2">
        {lead === undefined ? null : (
          <>
            {group(
              MATE_BAR_WORDS.leads,
              <Seat onOpen={() => onOpenSeat(lead.handle)} seat={lead} />,
            )}
            <Track />
          </>
        )}
        {group(
          CREW_KIND_WORDS.writer,
          builders.map((seat) => (
            <Seat key={seat.handle} onOpen={() => onOpenSeat(seat.handle)} seat={seat} />
          )),
        )}
        {you === null ? null : (
          <>
            <Track />
            {group(
              CREW_KIND_WORDS.reader,
              <span className="grid w-15 justify-items-center gap-1 pt-2 pb-1.5 text-caption font-medium text-foreground">
                <PersonAvatar name={you.name} size={24} />
                {MATE_BAR_WORDS.you}
              </span>,
            )}
          </>
        )}
      </div>
    </div>
  );
}
