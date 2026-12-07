/**
 * What the app bar's Mate and crew parts open.
 *
 * - The Mate's popover: its head, the Mate's name with ›, opens the Mate's settings page; under
 *   it its work by stop, as a list. Each stop is headed by its dot, its name and
 *   its count; each work is one row: the Mate's face (the builder's where one crewmate builds it
 *   alone), the title, the crew's faces and meter where a crew builds it, the phase mark and
 *   what it needs as one word at the row's end, and the open-in-panel press where a Draft's site
 *   answers. A row goes to its card, where the ask and its answers stand. Under a rule, its
 *   presses: Mark as unread marks its conversation unread, and the last archives the Mate's
 *   conversation and starts a fresh one, for its owner. With no work it is its head and those
 *   presses.
 * - The crews' popover: one block per crew in the order they were made, hairlines between them:
 *   its name, at its end the meter with figures, "Up next" or Setting up; under it its task while
 *   it has one; then its line-up at 32. A face opens that crewmate's conversation in that crew (its
 *   page in the Crew tab where it has none there yet). In a crewmate's conversation its face stands
 *   marked in its crew, and under a hairline its own presses. Its foot: the Crew tab.
 */
import { WORK_EMPTY_WORDS } from "@t3tools/client-runtime/zerops";
import type { CrewLineUpReader } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  MATE_BAR_WORDS,
  mateBarLineUp,
  type MateBarCrew,
  type MateBarRow,
  type MateBarSeat,
} from "@t3tools/client-runtime/zerops/mateBar";
import { WORK_CARD_WORDS, WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  ArchiveIcon,
  ArrowUpRightIcon,
  ChevronRightIcon,
  MailIcon,
  PanelRightIcon,
  UsersIcon,
} from "lucide-react";
import { Fragment } from "react";

import { SettingsPopoverHead } from "~/components/settingsNext/SettingsPopoverHead";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Meter } from "~/components/ui/meter";
import { PopoverClose } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { StopGlyph, stopInk } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { CrewLineUp, MateFace } from "~/components/zerops/primitives";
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
        <Meter
          label={said}
          size="sm"
          tone="primary"
          value={meter.total === 0 ? 0 : meter.done / meter.total}
        />
      </span>
      {`${String(meter.done)}/${String(meter.total)}`}
    </span>
  );
}

export function MatePopover({
  mateName,
  groups,
  onSettings = null,
  onMarkUnread,
  onStartFresh = null,
}: {
  readonly mateName: string;
  readonly groups: ReadonlyArray<MatePopoverGroup>;
  /** Opens the Mate's settings page; `null` where its project's Mates do not list it. */
  readonly onSettings?: (() => void) | null;
  readonly onMarkUnread?: (() => void) | undefined;
  readonly onStartFresh?: (() => void) | null;
}) {
  const anySite = groups.some((group) => group.rows.some((row) => row.onSite !== null));
  const anyRow = groups.some((group) => group.rows.length > 0);
  const anyPress = onMarkUnread !== undefined || onStartFresh !== null;
  return (
    <div
      aria-label={MATE_BAR_WORDS.mateSaid(mateName)}
      className={cn(
        "grid max-w-full min-w-0 gap-2.5 pb-2",
        anyRow && "@container/work w-180",
        onSettings === null && "pt-2",
      )}
    >
      {onSettings === null ? null : (
        <SettingsPopoverHead
          label={MATE_BAR_WORDS.openSettings(mateName)}
          name={mateName}
          onOpen={onSettings}
          surface="mate-popover-settings"
        />
      )}
      {groups.map((group) => {
        if (group.rows.length === 0) return null;
        const waits = group.rows.some((row) => row.waits);
        const name = WORK_PHASE_WORDS[group.stop];
        return (
          <section className="mx-3 grid gap-0.5" key={group.stop}>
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
      {anyPress ? (
        <>
          {anyRow ? (
            <div className="mx-3">
              <Separator />
            </div>
          ) : null}
          {onMarkUnread === undefined ? null : (
            <PopoverClose
              onClick={onMarkUnread}
              render={<Button className="mx-3 justify-self-start" size="sm" variant="ghost" />}
            >
              <MailIcon aria-hidden="true" />
              {MATE_BAR_WORDS.markUnread}
            </PopoverClose>
          )}
          {onStartFresh === null ? null : (
            <PopoverClose
              data-zerops-start-fresh
              onClick={onStartFresh}
              render={<Button className="mx-3 justify-self-start" size="sm" variant="ghost" />}
            >
              <ArchiveIcon aria-hidden="true" />
              {MATE_BAR_WORDS.startFresh}
            </PopoverClose>
          )}
        </>
      ) : anyRow ? null : (
        <Text className="mx-3 px-2 py-1.5" render={<p />} variant="description">
          {WORK_EMPTY_WORDS.draft}
        </Text>
      )}
    </div>
  );
}

/** What a crew does, at its block's end: its meter with figures, Up next, Setting up, or nothing. */
function CrewDoingEnd({ doing }: { readonly doing: MateBarCrew["doing"] }) {
  switch (doing.kind) {
    case "at-work":
      return doing.meter === null ? null : <PiecesMeter meter={doing.meter} />;
    case "up-next":
      return (
        <Text render={<span />} variant="remark">
          {WORK_CARD_WORDS.upNext}
        </Text>
      );
    case "setting-up":
      return (
        <Text className="flex items-center gap-1.5" render={<span />} variant="remark">
          <Spinner aria-hidden="true" size="xs" tone="busy" />
          {CREW_WORDS.settingUp}
        </Text>
      );
    case "free":
      return null;
  }
}

/** A crew's task under its name while it has one: its stop's glyph, its title on one line. */
function CrewTask({ doing }: { readonly doing: MateBarCrew["doing"] }) {
  const task =
    doing.kind === "at-work"
      ? { stop: 1 as const, title: doing.task.title }
      : doing.kind === "up-next"
        ? { stop: 0 as const, title: doing.title }
        : null;
  if (task === null) return null;
  return (
    <Text className="mt-0.5 flex min-w-0 items-center gap-1.5" render={<p />} variant="remark">
      <StopGlyph label={WORK_PHASE_WORDS[task.stop]} stop={task.stop} />
      <span className="min-w-0 truncate">{task.title}</span>
    </Text>
  );
}

/** The crewmate whose conversation is open, and its own presses in the crews' popover. */
export interface CrewPopoverCrewmate {
  /** The crew whose conversation it is: its face stands marked there. */
  readonly crewId: string;
  readonly handle: string;
  readonly name: string;
  /** Opens the site it runs; `null` while it runs none. */
  readonly onSite: (() => void) | null;
  /** Its page in the Crew tab; `null` where this conversation's panel shows no Crew tab. */
  readonly onPage: (() => void) | null;
  /** Starts this conversation fresh; `null` where the reader may not. */
  readonly onClear: (() => void) | null;
  /** A press would act on a crew not read yet, or one is on its way. */
  readonly busy: boolean;
}

export function CrewPopover({
  mateName,
  crews,
  you,
  crewmate = null,
  onFace,
  onCrewTab,
}: {
  readonly mateName: string;
  /** The Mate's crews in the order they were made (`mateBar`). */
  readonly crews: ReadonlyArray<MateBarCrew>;
  /** The reader, in Reviews where nobody sits there. */
  readonly you: CrewLineUpReader | null;
  /** In a crewmate's conversation, that crewmate. */
  readonly crewmate?: CrewPopoverCrewmate | null;
  /** A face's press in a crew's block (`mateBarSeatOpens` says where it goes). */
  readonly onFace: (crew: MateBarCrew, handle: string) => void;
  /** Opens the Crew tab; `undefined` where this conversation's panel shows no Crew tab. */
  readonly onCrewTab: (() => void) | undefined;
}) {
  return (
    <div
      aria-label={MATE_BAR_WORDS.crews(mateName)}
      className="grid w-90 max-w-full [--mark-ground:var(--color-popover)]"
      role="group"
    >
      {crews.map((crew, index) => (
        <Fragment key={crew.id}>
          {index === 0 ? null : <Separator />}
          <section aria-label={crew.name} className="grid min-w-0 px-4 pt-3 pb-3.5">
            <div className="flex min-h-5 min-w-0 items-center gap-3">
              <h4 className="min-w-0 flex-1 truncate text-body font-semibold text-foreground">
                {crew.name}
              </h4>
              <CrewDoingEnd doing={crew.doing} />
            </div>
            <CrewTask doing={crew.doing} />
            <CrewLineUp
              className="mt-2.5"
              lineUp={mateBarLineUp(
                crew,
                you,
                crewmate?.crewId === crew.id ? crewmate.handle : null,
              )}
              onFace={(handle) => onFace(crew, handle)}
            />
          </section>
        </Fragment>
      ))}
      {crewmate === null ? null : (
        <>
          <Separator />
          <div className="grid p-1.5">
            {crewmate.onSite === null ? null : (
              <PopoverClose
                onClick={crewmate.onSite}
                render={<Button className="w-full justify-start" variant="ghost" />}
              >
                {MATE_BAR_WORDS.openItsSite}
                <ArrowUpRightIcon aria-hidden="true" className="ms-auto text-muted-foreground" />
              </PopoverClose>
            )}
            {crewmate.onPage === null ? null : (
              <PopoverClose
                onClick={crewmate.onPage}
                render={<Button className="w-full justify-start" variant="ghost" />}
              >
                {MATE_BAR_WORDS.crewmatePage(crewmate.name)}
                <ChevronRightIcon aria-hidden="true" className="ms-auto text-muted-foreground" />
              </PopoverClose>
            )}
            {crewmate.onClear === null ? null : (
              <PopoverClose
                disabled={crewmate.busy}
                onClick={crewmate.onClear}
                render={<Button className="w-full justify-start" variant="ghost" />}
              >
                {MATE_BAR_WORDS.clearThisConversation}
              </PopoverClose>
            )}
          </div>
        </>
      )}
      {onCrewTab === undefined ? null : (
        <>
          <Separator />
          <div className="flex p-1.5">
            <PopoverClose onClick={onCrewTab} render={<Button size="sm" variant="ghost" />}>
              <UsersIcon aria-hidden="true" />
              {MATE_BAR_WORDS.crewTab}
            </PopoverClose>
          </div>
        </>
      )}
    </div>
  );
}
