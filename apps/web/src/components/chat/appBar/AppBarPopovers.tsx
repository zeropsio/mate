/**
 * What the app bar's parts open.
 *
 * - A card's head: what its part names, a press to its page where it has one (›).
 * - The project's card: under its head, Release while the Merged gate offers or runs one, and the
 *   Board with the tasks nobody has taken.
 * - The Mate's work list, under its card's head: its work by stop, each stop a muted label (its
 *   glyph, its name, its count). A row is the work's #N in its phase's ink, wearing the reader's
 *   mark where its step is theirs, its title, and at its end what its card says of where it stands,
 *   where it says anything. The whole row is one press: a Draft's opens its side panel, where its
 *   presses are. With no row it says "Nothing in progress"; the tasks taken into the Mate that wait
 *   their turn are said under it.
 * - The crews' card: one block per crew in the order they were made, hairlines between them:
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
  type MateBarRelease,
  type MateBarCrew,
  type MateBarRow,
} from "@t3tools/client-runtime/zerops/mateBar";
import { WORK_CARD_WORDS, WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  ArrowUpRightIcon,
  ChevronRightIcon,
  RocketIcon,
  SquareKanbanIcon,
  TriangleAlertIcon,
  UsersIcon,
} from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Chip } from "~/components/ui/chip";
import { Meter } from "~/components/ui/meter";
import { PopoverClose } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { StopGlyph, WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { CrewLineUp } from "~/components/zerops/primitives";
import { cn } from "~/lib/utils";

/** One work in the Mate's work list: `mateBar`'s row, its card's words and where it goes. */
export type MatePopoverRow = Pick<
  MateBarRow,
  "key" | "title" | "stop" | "waits" | "failed" | "number"
> & {
  /** What its card says of where it stands, drawn by `WorkRowWords`; nothing where it says none. */
  readonly words: ReactNode;
  /** Goes where the row opens (`MateBarOpen`): a Draft's side panel, the task, the crew's run. */
  readonly onOpen: () => void;
  /** A task with no Draft yet: its row leads with the Board's glyph where a Draft's #N stands. */
  readonly onBoard?: true;
};

export interface MatePopoverGroup {
  readonly stop: 1 | 2;
  readonly rows: ReadonlyArray<MatePopoverRow>;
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

/** A row's words at its end, muted; nothing where its card says none. */
export function WorkRowWords({ words }: { readonly words: string | null }) {
  return words === null || words === "" ? null : (
    <Text className="min-w-0" render={<span />} truncate variant="meta">
      {words}
    </Text>
  );
}

/** A work's row: one press, its #N, its title and its card's words. */
function WorkRow({ row }: { readonly row: MatePopoverRow }) {
  const tone = row.failed === true ? "failed" : "own";
  const chip =
    row.number !== undefined ? (
      <Chip form="change" ink={{ stop: row.stop, tone }}>
        {WORK_CARD_WORDS.number(row.number)}
      </Chip>
    ) : row.onBoard === true ? (
      <SquareKanbanIcon aria-hidden="true" className="size-4 text-muted-foreground" />
    ) : null;
  return (
    <PopoverClose
      onClick={row.onOpen}
      render={
        <Button
          className="group/row col-span-full grid grid-cols-subgrid text-start"
          variant="bare"
        />
      }
    >
      <span className="col-span-full grid min-h-11 grid-cols-subgrid items-center rounded-control px-2.5 transition-colors duration-150 ease-out-strong pointer-fine:group-hover/row:bg-item-hover">
        {chip === null ? <span /> : row.waits ? <WaitsOnYou>{chip}</WaitsOnYou> : chip}
        <Text render={<span />} truncate variant="heading">
          {row.title}
        </Text>
        {row.words}
      </span>
    </PopoverClose>
  );
}

/**
 * A card's head: the Mate's face (a project has no picture of its own: its mark is its Mates' faces), the name,
 * what follows the name and one press to its page where it has one, as its › says; `onOpen` `null`: it only names.
 */
export function CardHead({
  lead,
  name,
  trailing,
  said,
  onOpen,
}: {
  readonly lead?: ReactNode;
  readonly name: string;
  readonly trailing?: ReactNode;
  /** Where its press goes, as a reader who cannot see the › hears it. */
  readonly said: string;
  readonly onOpen: (() => void) | null;
}) {
  const look = (
    <span className="flex min-h-12 min-w-0 items-center gap-2.5 rounded-control px-2.5 transition-colors duration-150 ease-out-strong pointer-fine:group-hover/head:bg-item-hover">
      {lead}
      <span className="min-w-0 truncate text-body font-semibold text-foreground">{name}</span>
      {trailing}
      {onOpen === null ? null : (
        <ChevronRightIcon
          aria-hidden="true"
          className="ms-auto size-4 shrink-0 text-muted-foreground"
        />
      )}
    </span>
  );
  return (
    <div className="grid p-1.5">
      {onOpen === null ? (
        look
      ) : (
        <PopoverClose
          aria-label={said}
          onClick={onOpen}
          render={<Button className="group/head grid text-start" variant="bare" />}
        >
          {look}
        </PopoverClose>
      )}
    </div>
  );
}

/** Release in the project's card: its press while the gate offers it or its log, its steps while it runs. */
function ReleaseRow({
  release,
  onRelease,
}: {
  readonly release: MateBarRelease;
  readonly onRelease: ((from: HTMLElement) => void) | undefined;
}) {
  const { pill } = release;
  if (pill === null) return null;
  if (pill.pulse) {
    const said = release.said ?? pill.word;
    return (
      <div aria-label={said} className="flex h-9 items-center gap-2 px-3 text-body" role="status">
        <Spinner size="sm" tone="busy" />
        <span className="min-w-0 truncate font-medium text-foreground">{pill.word}</span>
        {release.progress === null ? null : (
          <span className="ms-auto flex shrink-0 items-center gap-2 text-line text-muted-foreground tabular-nums">
            <span className="flex w-10">
              <Meter
                size="sm"
                tone="primary"
                value={release.progress.done / release.progress.total}
              />
            </span>
            {`${String(release.progress.done)}/${String(release.progress.total)}`}
          </span>
        )}
      </div>
    );
  }
  const danger = pill.tone === "danger";
  return (
    <PopoverClose
      aria-description={release.said ?? undefined}
      onClick={(event) => onRelease?.(event.currentTarget)}
      render={
        <Button className="w-full justify-start" variant={danger ? "destructive-ghost" : "ghost"} />
      }
    >
      {danger ? <TriangleAlertIcon aria-hidden="true" /> : <RocketIcon aria-hidden="true" />}
      {pill.word}
    </PopoverClose>
  );
}

/**
 * The project's card under its head: Release while the Merged gate offers or runs one, then the
 * Board with the tasks nobody has taken, marked where the person stands on it.
 */
export function ProjectCard({
  head,
  release,
  board,
  boardHere,
  onBoard,
  onRelease,
}: {
  readonly head: ReactNode;
  readonly release: MateBarRelease;
  /** The tasks nobody has taken; `null` until they are read. */
  readonly board: number | null;
  readonly boardHere: boolean;
  readonly onBoard: () => void;
  readonly onRelease: ((from: HTMLElement) => void) | undefined;
}) {
  return (
    <div className="grid w-72 max-w-full">
      {head}
      <Separator />
      <div className="grid gap-0.5 p-1.5">
        <ReleaseRow onRelease={onRelease} release={release} />
        <PopoverClose
          aria-current={boardHere ? "page" : undefined}
          // The kit draws a pressed press from `data-pressed`: the Board the person stands on.
          data-pressed={boardHere ? "" : undefined}
          onClick={onBoard}
          render={<Button className="w-full justify-start" variant="ghost" />}
        >
          <SquareKanbanIcon aria-hidden="true" />
          {MATE_BAR_WORDS.board}
          {board === null || board === 0 ? null : (
            <Badge className="ms-auto" count>
              {String(board)}
            </Badge>
          )}
        </PopoverClose>
      </div>
    </div>
  );
}

export function MatePopover({
  mateName,
  groups,
  queued,
  unread,
}: {
  readonly mateName: string;
  readonly groups: ReadonlyArray<MatePopoverGroup>;
  /** The tasks taken into the Mate that wait their turn, said under its rows. */
  readonly queued: number;
  /** HQ sent changes this build could not read: the list is not whole, said under it. */
  readonly unread?: string | undefined;
}) {
  const anyRow = groups.some((group) => group.rows.length > 0);
  return (
    <div
      aria-label={MATE_BAR_WORDS.mateSaid(mateName)}
      className={cn(
        // One grid for every group's rows: each title starts on one edge, whatever leads its row.
        "grid max-w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2.5 gap-y-2.5 py-2 [--mark-ground:var(--color-popover)]",
        // As wide as its rows ask, up to the width a long title truncates at.
        anyRow && "w-max min-w-72 max-w-140",
      )}
    >
      {groups.map((group) => {
        if (group.rows.length === 0) return null;
        const name = WORK_PHASE_WORDS[group.stop];
        return (
          <section className="col-span-full mx-2 grid grid-cols-subgrid gap-y-0.5" key={group.stop}>
            <Text
              className="col-span-full flex h-7 items-center gap-2 px-2.5"
              render={<h4 />}
              variant="meta"
            >
              <StopGlyph label={name} stop={group.stop} />
              {name}
              <span>{group.rows.length}</span>
            </Text>
            <ul className="col-span-full grid grid-cols-subgrid">
              {group.rows.map((row) => (
                <li className="col-span-full grid grid-cols-subgrid" key={row.key}>
                  <WorkRow row={row} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {anyRow ? null : (
        <Text className="col-span-full mx-3 px-2 py-1.5" render={<p />} variant="description">
          {WORK_EMPTY_WORDS.draft}
        </Text>
      )}
      {queued === 0 ? null : (
        <Text className="col-span-full mx-3 px-2 py-1.5" render={<p />} variant="note">
          {MATE_BAR_WORDS.queuedSaid(queued)}
        </Text>
      )}
      {unread === undefined ? null : (
        <Text
          // It wraps to the rows' width rather than widening the list.
          className="col-span-full mx-3 px-2 py-1.5 contain-inline-size"
          render={<p />}
          role="status"
          variant="note"
        >
          {unread}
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

/** The crewmate whose conversation is open, and its own presses in the crews' card. */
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
  /** A face's press in a crew's block (`crewSeatOpens` says where it goes). */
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
