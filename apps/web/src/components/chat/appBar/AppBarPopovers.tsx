/**
 * What the app bar's Mate and crew parts open.
 *
 * - The Mate's popover: its work by stop, as a list. Each stop is headed by its dot, its name and
 *   its count; each work is one row: the Mate's face (the builder's where one crewmate builds it
 *   alone), the title, the crew's faces and meter where a crew builds it, the phase mark and
 *   what it needs as one word at the row's end, and the open-in-panel press where a Draft's site
 *   answers. A row goes to its card, where the ask and its answers stand. Its last press, under a
 *   rule, archives the Mate's conversation and starts a fresh one, for its owner. With no work it
 *   is that press alone, the size of a menu.
 * - The crews' popover: each of the Mate's crews, the one at work first, as one row: its faces, its
 *   name, and what it does (its task with its meter, its task up next, or Free). A face opens that
 *   crewmate's conversation; the row opens the Crew tab at that crew.
 */
import { WORK_EMPTY_WORDS } from "@t3tools/client-runtime/zerops";
import { CREW_WORDS, crewOpenTip } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  MATE_BAR_WORDS,
  type MateBarCrew,
  type MateBarRow,
  type MateBarSeat,
} from "@t3tools/client-runtime/zerops/mateBar";
import { WORK_CARD_WORDS, WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { ArchiveIcon, PanelRightIcon } from "lucide-react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Meter } from "~/components/ui/meter";
import { PopoverClose } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { StopGlyph, stopInk } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateFace } from "~/components/zerops/primitives";
import { cn } from "~/lib/utils";

import type { BarFace } from "./AppBar";

/** One work in the Mate's popover: `mateBar`'s row, with who leads it and its presses. */
export type MatePopoverRow = Omit<MateBarRow, "open"> & {
  /** Who leads the row: the Mate. */
  readonly face: BarFace;
  /** Opens the Draft's site beside the chat, where it answers. */
  readonly onSite: (() => void) | null;
  /** Goes where the row opens (`MateBarOpen`): its card, the task, the Code tab. */
  readonly onOpen: () => void;
};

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
  const anyRow = groups.some((group) => group.rows.length > 0);
  return (
    <div
      aria-label={MATE_BAR_WORDS.mateSaid(mateName)}
      className={cn("grid max-w-full gap-2.5", anyRow ? "@container/work w-174 py-1" : undefined)}
    >
      {groups.map((group) => {
        if (group.rows.length === 0) return null;
        const waits = group.rows.some((row) => row.waits);
        const name = WORK_PHASE_WORDS[group.stop];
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
              {group.rows.map((row) => {
                const tone = row.failed === true ? "failed" : row.waits ? "attention" : "own";
                return (
                  <li
                    className={cn(
                      "relative grid min-h-11 items-center gap-3 rounded-control ps-2 pe-1.5 pointer-fine:hover:bg-item-hover",
                      anySite
                        ? "grid-cols-[24px_minmax(0,1fr)_minmax(0,max-content)_32px] @xl/work:grid-cols-[24px_minmax(0,1fr)_auto_minmax(0,max-content)_32px]"
                        : "grid-cols-[24px_minmax(0,1fr)_minmax(0,max-content)] @xl/work:grid-cols-[24px_minmax(0,1fr)_auto_minmax(0,max-content)]",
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
                                className="flex max-w-full min-w-0 items-baseline justify-self-start after:absolute after:inset-0"
                                variant="bare"
                              />
                            }
                          />
                        }
                      >
                        <Text render={<span />} truncate variant="heading">
                          {row.title}
                        </Text>
                        {row.note === null ? null : (
                          // The quiet fact gives way before the title does.
                          <Text
                            className="ms-2 shrink-[4]"
                            render={<span />}
                            translate="no"
                            truncate
                            variant="remark"
                          >
                            {row.note}
                          </Text>
                        )}
                      </TooltipTrigger>
                      <TooltipPopup side="bottom">{MATE_BAR_WORDS.showInConversation}</TooltipPopup>
                    </Tooltip>
                    <span className="hidden items-center gap-2.5 @xl/work:flex">
                      {row.crew === null ? null : (
                        <>
                          <Faces seats={row.crew.seats} />
                          {row.crew.meter === null ? null : <PiecesMeter meter={row.crew.meter} />}
                        </>
                      )}
                    </span>
                    <span className="flex min-w-0 items-center justify-end gap-2">
                      <StopGlyph label={name} stop={row.stop} tone={tone} />
                      {row.number === undefined ? null : (
                        <span
                          className={cn("shrink-0 text-line tabular-nums", stopInk(row.stop, tone))}
                        >
                          {WORK_CARD_WORDS.number(row.number)}
                        </span>
                      )}
                      {row.word === null ? null : (
                        <span
                          className={cn(
                            "min-w-0 truncate text-line font-medium",
                            tone === "own" ? "text-muted-foreground" : stopInk(row.stop, tone),
                          )}
                        >
                          {row.word}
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
                );
              })}
            </ul>
          </section>
        );
      })}
      {onStartFresh === null ? (
        anyRow ? null : (
          <Text className="px-2 py-1.5" render={<p />} variant="description">
            {WORK_EMPTY_WORDS.draft}
          </Text>
        )
      ) : (
        <>
          {anyRow ? <Separator /> : null}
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

/** A crewmate's face in its crew's row: pressed, that crewmate's conversation. */
function SeatFace({
  seat,
  said,
  onOpen,
}: {
  readonly seat: MateBarSeat;
  readonly said: string;
  readonly onOpen: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <PopoverClose
            aria-label={said}
            onClick={onOpen}
            render={<Button className="relative z-1" shape="round" variant="bare" />}
          />
        }
      >
        <MateFace
          shape={seat.shape}
          size={24}
          state={seat.asks ? "needs" : seat.working ? "working" : "idle"}
          tint={seat.tint}
        />
      </TooltipTrigger>
      <TooltipPopup side="bottom">{said}</TooltipPopup>
    </Tooltip>
  );
}

/** What a crew works on, where it has a task: its run's, or the one up next. */
const crewTaskOf = (doing: MateBarCrew["doing"]): string | null =>
  doing.kind === "at-work" ? doing.task.title : doing.kind === "up-next" ? doing.title : null;

/** What a crew does, at its row's end: its meter, Up next, or Free. */
function CrewDoingEnd({ doing }: { readonly doing: MateBarCrew["doing"] }) {
  switch (doing.kind) {
    case "at-work":
      return doing.meter === null ? null : <PiecesMeter meter={doing.meter} />;
    case "up-next":
      return (
        <Text render={<span />} variant="description">
          {WORK_CARD_WORDS.upNext}
        </Text>
      );
    case "free":
      return (
        <Text render={<span />} variant="description">
          {CREW_WORDS.free}
        </Text>
      );
  }
}

export function CrewPopover({
  mateName,
  crews,
  onOpenSeat,
  onOpenCrew,
}: {
  readonly mateName: string;
  /** The Mate's crews, the one at work first (`mateBar`). */
  readonly crews: ReadonlyArray<MateBarCrew>;
  /** Opens a face's conversation in the crew of its row. */
  readonly onOpenSeat: (seat: MateBarSeat) => void;
  /** Opens the Crew tab at a crew; `undefined` where this conversation's panel shows no Crew tab. */
  readonly onOpenCrew: ((crewId: string) => void) | undefined;
}) {
  return (
    <ul
      aria-label={MATE_BAR_WORDS.crews(mateName)}
      // As wide as its rows need. Each row a subgrid: the crews' names line up whatever their
      // faces, and what each does stands at the end. On a phone a crew's task goes under its name.
      className="grid w-max max-w-full grid-cols-[auto_minmax(0,1fr)_auto] py-0.5 sm:grid-cols-[auto_auto_auto_auto]"
    >
      {crews.map((crew) => {
        const task = crewTaskOf(crew.doing);
        const name = (
          <Text render={<span />} truncate variant="heading">
            {crew.name}
          </Text>
        );
        return (
          <li
            className={cn(
              "relative col-span-full grid min-h-11 grid-cols-subgrid items-center gap-3 rounded-control py-1 ps-1.5 pe-2",
              onOpenCrew === undefined ? undefined : "pointer-fine:hover:bg-item-hover",
            )}
            key={crew.id}
          >
            <span className="flex items-center gap-0.5">
              {crew.seats.map((seat) => (
                <SeatFace
                  key={seat.handle}
                  onOpen={() => onOpenSeat(seat)}
                  said={MATE_BAR_WORDS.crewmateSaid(seat.name, mateName, crew.name)}
                  seat={seat}
                />
              ))}
            </span>
            <span className="grid max-w-48 min-w-0">
              {onOpenCrew === undefined ? (
                name
              ) : (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <PopoverClose
                        onClick={() => onOpenCrew(crew.id)}
                        render={
                          <Button
                            className="flex max-w-full min-w-0 justify-self-start after:absolute after:inset-0"
                            variant="bare"
                          />
                        }
                      />
                    }
                  >
                    {name}
                  </TooltipTrigger>
                  <TooltipPopup side="bottom">{crewOpenTip(crew.name)}</TooltipPopup>
                </Tooltip>
              )}
              {task === null ? null : (
                <Text className="sm:hidden" render={<span />} truncate variant="note">
                  {task}
                </Text>
              )}
            </span>
            <span className="hidden max-w-96 min-w-0 sm:flex">
              {task === null ? null : (
                <Text render={<span />} truncate variant="description">
                  {task}
                </Text>
              )}
            </span>
            <span className="flex justify-end">
              <CrewDoingEnd doing={crew.doing} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
