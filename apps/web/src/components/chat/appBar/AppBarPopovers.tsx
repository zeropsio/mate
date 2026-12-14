/**
 * What the app bar's parts open.
 *
 * - A card's head: what its part names, a press to its page where it has one (›).
 * - The project's card: its head in two lines, the project's name with its › and under it
 *   Production's line (the version it runs → Release, or the release that failed); under the rule,
 *   the Board with the tasks nobody has taken.
 * - The Mate's work list, under its card's head: its work by stop, each stop a muted label (its
 *   glyph, its name, its count). A row leads with what the work is known by: its #N in its phase's
 *   ink, and before a Draft numbers it the Board's mark or a quote on the number's own ground; the
 *   reader's mark stands on it where its step is theirs. Then its title, and at its end where it
 *   stands: the act it needs of the reader in the attention ink, else what its card says, a crew's
 *   pieces done of planned, a builder's face. No row stands with its lead or its end empty but a
 *   Draft whose card says nothing. The whole row is one press: a Draft's opens its side panel,
 *   where its presses are. With no row it says "Nothing in progress"; the tasks taken into the
 *   Mate that wait their turn are said under it.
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
  QuoteIcon,
  RocketIcon,
  SquareKanbanIcon,
  TriangleAlertIcon,
  UsersIcon,
} from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Chip } from "~/components/ui/chip";
import { Meter } from "~/components/ui/meter";
import { PopoverClose } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { StateWord } from "~/components/ui/state-word";
import { StopGlyph, WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { PiecesMeter as RunMeter } from "~/components/ask/EndedRunRow";
import type { CrewRunMeter } from "~/components/ask/crewRunCard.logic";
import {
  BoardPressWords,
  CrewLineUp,
  MateFace,
  RunsThen,
  VersionChip,
} from "~/components/zerops/primitives";
import { cn } from "~/lib/utils";

/** One work in the Mate's work list: `mateBar`'s row, what its card alone says and where it goes. */
export type MatePopoverRow = MateBarRow & {
  /**
   * What only its card says of where it stands: a Draft's word, read while the list is open
   * (`WorkRowWords`), a crew's run on its task (`CrewRunSaid`); nothing where it says none.
   */
  readonly said: ReactNode;
  /** Goes where the row opens (`MateBarOpen`): a Draft's side panel, the task, the crew's run. */
  readonly onOpen: () => void;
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

/**
 * A crew's run at its task's row's end, as its card's folded row says it in the chat: its pieces
 * done of planned, the card's own meter, and before a plan its step in a word (Planning).
 */
export function CrewRunSaid({
  meter,
  word,
}: {
  readonly meter: CrewRunMeter | null;
  readonly word: string | null;
}) {
  return meter === null ? (
    <WorkRowWords words={word} />
  ) : (
    <RunMeter meter={meter} words={`${String(meter.done)} of ${String(meter.total)}`} />
  );
}

/** Where a row stands, at its end: the first of these it has. */
function WorkRowEnd({ row }: { readonly row: MatePopoverRow }) {
  // The list says what holds it once (`MatePopover`'s `hold`): its row keeps its mark alone.
  if (row.held === true) return null;
  if (row.need !== undefined) return <StateWord tone="warning">{row.need}</StateWord>;
  if (row.word !== undefined) return <WorkRowWords words={row.word} />;
  if (row.builder !== undefined)
    return (
      <Text className="flex min-w-0 items-center gap-1.5" render={<span />} variant="meta">
        <MateFace
          size={16}
          state={row.builder.working ? "working" : "idle"}
          tint={row.builder.tint}
        />
        <span className="min-w-0 truncate">{row.builder.name}</span>
      </Text>
    );
  return row.said;
}

/** A work's row: one press, what it is known by, its title and where it stands. */
function WorkRow({ row }: { readonly row: MatePopoverRow }) {
  const tone = row.failed === true ? "failed" : "own";
  const lead =
    row.number !== undefined ? (
      <Chip form="change" ink={{ stop: row.stop, tone }}>
        {WORK_CARD_WORDS.number(row.number)}
      </Chip>
    ) : (
      <Chip form="mark" muted>
        {row.knownBy === "task" ? (
          <SquareKanbanIcon aria-hidden="true" />
        ) : (
          <QuoteIcon aria-hidden="true" />
        )}
      </Chip>
    );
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
        {row.waits ? <WaitsOnYou>{lead}</WaitsOnYou> : lead}
        <Text render={<span />} truncate variant="heading">
          {row.title}
        </Text>
        {/* Every row's end stands on the list's end edge, whatever it holds. */}
        <span className="flex min-w-0 justify-end">
          <WorkRowEnd row={row} />
        </span>
      </span>
    </PopoverClose>
  );
}

/**
 * A card's head: the Mate's face (a project has no picture of its own: its mark is its Mates' faces), the name,
 * what follows the name and one press to its page where it has one, as its › says; `onOpen` `null`: it only names.
 * `line`: a second line under the name, the project's Production.
 */
export function CardHead({
  lead,
  name,
  trailing,
  line,
  said,
  onOpen,
}: {
  readonly lead?: ReactNode;
  readonly name: string;
  readonly trailing?: ReactNode;
  readonly line?: ReactNode;
  /** Where its press goes, as a reader who cannot see the › hears it. */
  readonly said: string;
  readonly onOpen: (() => void) | null;
}) {
  const look = (
    <span
      className={cn(
        "flex min-w-0 items-center gap-2.5 rounded-control px-2.5 transition-colors duration-150 ease-out-strong pointer-fine:group-hover/head:bg-item-hover",
        line === undefined ? "min-h-12" : "min-h-10",
      )}
    >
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
    <div className={cn("grid p-1.5", line !== undefined && "pb-2")}>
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
      {line}
    </div>
  );
}

/**
 * Production's line under the project's name: the version it runs, then what goes out next — the
 * Release press, hugging its words, while the Merged gate offers one, or the release that failed,
 * a quiet red press; each opens that release's sheet. With nothing to release the version stands
 * alone; with nothing running, what goes out stands alone.
 */
export function ProductionLine({
  version,
  release,
  onRelease,
}: {
  readonly version: string | null;
  readonly release: MateBarRelease;
  readonly onRelease: ((from: HTMLElement) => void) | undefined;
}) {
  const { pill } = release;
  const failed = pill?.tone === "danger";
  return (
    <div className="flex min-h-8 min-w-0 items-center gap-1.5 ps-2.5">
      {version === null ? null : pill === null ? (
        <VersionChip version={version} />
      ) : (
        <RunsThen version={version} />
      )}
      {pill === null ? null : (
        <PopoverClose
          aria-description={release.said ?? undefined}
          onClick={(event) => onRelease?.(event.currentTarget)}
          render={
            <Button
              className={cn("min-w-0", failed && "-ms-1")}
              variant={failed ? "destructive-ghost" : "secondary"}
            />
          }
        >
          {failed ? <TriangleAlertIcon aria-hidden="true" /> : <RocketIcon aria-hidden="true" />}
          <span className="min-w-0 truncate">{pill.word}</span>
        </PopoverClose>
      )}
    </div>
  );
}

/** The project's card: its head (its name, Production's line), and under the rule the Board. */
export function ProjectCard({
  head,
  board,
  boardHere,
  onBoard,
}: {
  readonly head: ReactNode;
  /** The tasks nobody has taken; `null` until they are read. */
  readonly board: number | null;
  readonly boardHere: boolean;
  readonly onBoard: () => void;
}) {
  return (
    <div className="grid w-72 max-w-full">
      {head}
      <Separator />
      <div className="grid p-1.5">
        <PopoverClose
          aria-current={boardHere ? "page" : undefined}
          // The kit draws a pressed press from `data-pressed`: the Board the person stands on.
          data-pressed={boardHere ? "" : undefined}
          onClick={onBoard}
          render={<Button className="w-full justify-start" variant="ghost" />}
        >
          <BoardPressWords board={board} />
        </PopoverClose>
      </div>
    </div>
  );
}

export function MatePopover({
  mateName,
  groups,
  hold,
  queued,
  unread,
}: {
  readonly mateName: string;
  readonly groups: ReadonlyArray<MatePopoverGroup>;
  /**
   * What holds two or more of its Drafts, freed by one press (`MateBar.hold`): said once over the
   * rows, which keep their mark alone.
   */
  readonly hold?:
    | { readonly cause: string; readonly press: string; readonly onPress: () => void }
    | undefined;
  /** The tasks taken into the Mate that wait their turn, said under its rows. */
  readonly queued: number;
  /** HQ sent changes this build could not read: the list is not whole, said under it. */
  readonly unread?: string | undefined;
}) {
  const anyRow = groups.some((group) => group.rows.length > 0);
  return (
    <div
      aria-label={MATE_BAR_WORDS.mateSaid(mateName)}
      // One grid for every group's rows: each title starts on one edge, whatever leads its row.
      // A row's words take at most their column's cap, so a long one truncates before its title.
      // As wide as its card: its rows ask the card's width, up to where a long title truncates,
      // and reach its end edge where its head is the wider.
      className="grid max-w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_fit-content(15rem)] gap-x-2.5 gap-y-2.5 py-2 [--mark-ground:var(--color-popover)]"
    >
      {hold === undefined ? null : (
        <p className="col-span-full mx-1.5 flex items-center justify-between gap-3 px-2.5 py-1">
          <Text render={<span />} variant="remark">
            {hold.cause}
          </Text>
          <PopoverClose onClick={hold.onPress} render={<Button size="xs" variant="secondary" />}>
            {hold.press}
          </PopoverClose>
        </p>
      )}
      {groups.map((group) => {
        if (group.rows.length === 0) return null;
        const name = WORK_PHASE_WORDS[group.stop];
        return (
          <section
            className="col-span-full mx-1.5 grid grid-cols-subgrid gap-y-0.5"
            key={group.stop}
          >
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
        <Text className="col-span-full mx-1.5 px-2.5 py-1.5" render={<p />} variant="description">
          {WORK_EMPTY_WORDS.draft}
        </Text>
      )}
      {queued === 0 ? null : (
        <Text className="col-span-full mx-1.5 px-2.5 py-1.5" render={<p />} variant="note">
          {MATE_BAR_WORDS.queuedSaid(queued)}
        </Text>
      )}
      {unread === undefined ? null : (
        <Text
          // It wraps to the rows' width rather than widening the list.
          className="col-span-full mx-1.5 px-2.5 py-1.5 contain-inline-size"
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

/**
 * What holds a crew at work that only the reader can move, said under its task with its one press:
 * a crewmate whose agent's plan is used up, and its work on another agent (the crew card's press).
 */
export interface CrewPopoverHeld {
  readonly crewId: string;
  readonly words: string;
  readonly press: { readonly label: string; readonly onPress: (from: HTMLElement) => void } | null;
}

export function CrewPopover({
  mateName,
  crews,
  you,
  crewmate = null,
  held = null,
  onFace,
  onCrewTab,
}: {
  readonly mateName: string;
  /** The crew at work held where only the reader can move it; `null` while none is. */
  readonly held?: CrewPopoverHeld | null;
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
            {held?.crewId === crew.id ? (
              <div className="mt-1.5 flex min-w-0 items-center gap-2">
                <Text className="min-w-0 flex-1" render={<p />} variant="remark">
                  {held.words}
                </Text>
                {held.press === null ? null : (
                  <PopoverClose
                    onClick={(event) => held.press?.onPress(event.currentTarget)}
                    render={<Button size="sm" variant="secondary" />}
                  >
                    {held.press.label}
                  </PopoverClose>
                )}
              </div>
            ) : null}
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
