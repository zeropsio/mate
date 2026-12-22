/**
 * What the app bar's crews open, and the pieces of a work's row the tasks panel draws too.
 *
 * - The crews' card: one block per crew in the order they were made, hairlines between them:
 *   its name, at its end Setting up; under it its task while it has one, the very row the Mate's
 *   work list draws for it and opening where that row does (up next, ending in Up next); then its
 *   pieces under way, a row each as its crew's pulse says them (`crewPulsePieces`), then how many
 *   more are up next; then its line-up at 32. A face, and a piece's row, open that crewmate's
 *   conversation in that crew (its page in the Crew tab where it has none there yet). In a crewmate's conversation its face stands marked in its
 *   crew, and under a hairline its own presses. Its foot: the Crew tab.
 */
import type { CrewLineUpReader } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { formatRunClock } from "@t3tools/client-runtime/zerops";
import { CREW_PULSE_WORDS, CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  MATE_BAR_WORDS,
  mateBarLineUp,
  type MateBarCrew,
  type MateBarRow,
} from "@t3tools/client-runtime/zerops/mateBar";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  ArrowUpRightIcon,
  ChevronRightIcon,
  QuoteIcon,
  SquareKanbanIcon,
  UsersIcon,
} from "lucide-react";
import { type ComponentProps, Fragment, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Chip } from "~/components/ui/chip";
import { PopoverClose } from "~/components/ui/popover";
import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Badge } from "~/components/ui/badge";
import { Spinner } from "~/components/ui/spinner";
import { WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { PiecesMeter } from "~/components/ask/EndedRunRow";
import type { CrewRunMeter } from "~/components/ask/crewRunCard.logic";
import { CrewLineUp, MateFace } from "~/components/zerops/primitives";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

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

/** A row's words at its end, muted; nothing where its card says none. */
export function WorkRowWords({ words }: { readonly words: string | null }) {
  return words === null || words === "" ? null : (
    <Text className="min-w-0" render={<span />} truncate variant="meta">
      {words}
    </Text>
  );
}

/**
 * A row's word while work runs at its stop (its Mate at it, its Preview building): it stands out as
 * work under way, the Badge's info pill with a spinner in its ink leading it.
 */
export function WorkRowBusy({ words }: { readonly words: string }) {
  return (
    <Badge className="min-w-0" tone="info">
      <Spinner aria-hidden="true" size="xs" />
      <span className="min-w-0 truncate">{words}</span>
    </Badge>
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
    <PiecesMeter meter={meter} words={`${String(meter.done)} of ${String(meter.total)}`} />
  );
}

/** Where a row stands, at its end: the first of these it has. */
export function WorkRowEnd({ row }: { readonly row: MatePopoverRow }) {
  // The list says what holds it once (the tasks panel's `hold`): its row keeps its mark alone.
  if (row.held === true) return null;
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

/** The work list's three columns, every row's on one grid: its mark, its title, where it stands. */
const WORK_COLUMNS = "grid-cols-[auto_minmax(0,1fr)_fit-content(15rem)] gap-x-2.5";

/** What a work is known by: its Draft's number, else the Board's mark or a quote of the request. */
export function WorkLead({ row }: { readonly row: MateBarRow }) {
  const tone = row.failed === true ? "failed" : "own";
  return row.number !== undefined ? (
    <Chip form="change" ink={tone}>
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
}

/** A work's row: one press, what it is known by, its title and where it stands. */
function WorkRow({ row }: { readonly row: MatePopoverRow }) {
  const lead = <WorkLead row={row} />;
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

/** A piece of a crew's run under way, as its crew's pulse says it (`crewPulsePieces`). */
export interface CrewPopoverPiece {
  readonly taskId: string;
  readonly title: string;
  /** The crewmate on it, by handle: its face is its seat's in the crew. */
  readonly handle: string;
  /** Its crewmate has a turn running now. */
  readonly moves: boolean;
  /**
   * While it moves, what its crewmate does this moment in its conversation's words (its live step);
   * else why it does not move; `null` where nothing names it.
   */
  readonly words: string | null;
  /** When its crewmate's turn began, while it moves: its clock counts from it. */
  readonly since: string | null;
}

/** A crew's run as the crews card lists it under its task: what is under way, what comes after. */
export interface CrewPopoverRun {
  readonly pieces: ReadonlyArray<CrewPopoverPiece>;
  /** How many of its pieces wait their turn after those under way. */
  readonly upNext: number;
  /** A crew up next behind another: its line's words ("Up next, after Guestbook crew"). */
  readonly after: string | null;
}

/** How long a crewmate's turn has run, by the second. */
function TurnClock({ since }: { readonly since: string }) {
  const nowMs = useSecondsNowMs(true);
  const ms = nowMs - Date.parse(since);
  return Number.isNaN(ms) ? null : formatRunClock(Math.max(0, ms));
}

/** A piece under way: its crewmate's face, its title, what it does or why not, its turn's length. */
function PieceRow({
  piece,
  face,
  onOpen,
}: {
  readonly piece: CrewPopoverPiece;
  /** Its crewmate's face, as its seat in the crew wears it. */
  readonly face: Pick<ComponentProps<typeof MateFace>, "tint" | "shape"> | undefined;
  readonly onOpen: (() => void) | null;
}) {
  const row = {
    lead:
      face === undefined ? null : (
        <MateFace
          shape={face.shape}
          size={20}
          state={piece.moves ? "working" : "idle"}
          tint={face.tint}
        />
      ),
    title: piece.title,
    line: piece.words,
    meta: piece.moves && piece.since !== null ? <TurnClock since={piece.since} /> : null,
    size: "sm" as const,
  };
  return onOpen === null ? (
    <Row {...row} />
  ) : (
    <Row {...row} onClick={onOpen} pressable render={<PopoverClose />} />
  );
}

export function CrewPopover({
  mateName,
  crews,
  you,
  crewmate = null,
  held = null,
  runs,
  onFace,
  onCrewTab,
  rowOf,
}: {
  readonly mateName: string;
  /** Each crew's run as its pulse says it, by crew; a crew with no pulse has none. */
  readonly runs?: Readonly<Record<string, CrewPopoverRun>> | undefined;
  /** The crew at work held where only the reader can move it; `null` while none is. */
  readonly held?: CrewPopoverHeld | null;
  /** The Mate's crews in the order they were made (`mateBar`). */
  readonly crews: ReadonlyArray<MateBarCrew>;
  /** The reader, in Reviews where nobody sits there. */
  readonly you: CrewLineUpReader | null;
  /** In a crewmate's conversation, that crewmate. */
  readonly crewmate?: CrewPopoverCrewmate | null;
  /**
   * A face's press in a crew's block (`useOpenCrewSeat`): where `crewSeatOpens` says, `null`
   * where it opens nothing here, and the face is no press.
   */
  readonly onFace: (crew: MateBarCrew, handle: string) => (() => void) | null;
  /** Opens the Crew tab; `undefined` where this conversation's panel shows no Crew tab. */
  readonly onCrewTab: (() => void) | undefined;
  /** A crew's task as the Mate's work list draws it, and where its press goes. */
  readonly rowOf: (row: MateBarRow) => MatePopoverRow;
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
              {/* Its builders' copies are still being made. */}
              {crew.doing.kind === "setting-up" ? (
                <Text className="flex items-center gap-1.5" render={<span />} variant="remark">
                  <Spinner aria-hidden="true" size="xs" tone="busy" />
                  {CREW_WORDS.settingUp}
                </Text>
              ) : null}
            </div>
            {crew.work === null ? null : (
              // On the work list's columns, its ground on the card's inset as the Mate card's rows.
              <div className={cn("-mx-2.5 mt-1 grid", WORK_COLUMNS)}>
                {/* A crew up next says so once, under its task, with the crew it waits behind. */}
                <WorkRow
                  row={rowOf(
                    runs?.[crew.id]?.after == null ? crew.work : { ...crew.work, word: "" },
                  )}
                />
              </div>
            )}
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
            {/* A crew up next says behind whom; then a row per piece under way, and how many
                more wait their turn. */}
            {runs?.[crew.id]?.after == null ? null : (
              <Text className="mt-1" render={<p />} truncate variant="meta">
                {runs[crew.id]?.after}
              </Text>
            )}
            {(runs?.[crew.id]?.pieces.length ?? 0) === 0 ? null : (
              <div className="-mx-3 mt-1 grid">
                {runs?.[crew.id]?.pieces.map((piece) => (
                  <PieceRow
                    key={piece.taskId}
                    face={crew.seats.find((seat) => seat.handle === piece.handle)}
                    onOpen={onFace(crew, piece.handle)}
                    piece={piece}
                  />
                ))}
              </div>
            )}
            {(runs?.[crew.id]?.upNext ?? 0) === 0 ? null : (
              <Text className="mt-1" render={<p />} variant="meta">
                {CREW_PULSE_WORDS.moreUpNext(runs?.[crew.id]?.upNext ?? 0)}
              </Text>
            )}
            <CrewLineUp
              // Apart from the pieces under way, which are a group of their own.
              className={(runs?.[crew.id]?.pieces.length ?? 0) === 0 ? "mt-2.5" : "mt-5"}
              lineUp={mateBarLineUp(
                crew,
                you,
                crewmate?.crewId === crew.id ? crewmate.handle : null,
              )}
              onFace={(handle) => onFace(crew, handle)?.()}
              pressable={(handle) => onFace(crew, handle) !== null}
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
